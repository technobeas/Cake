import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, dateToISO, isoToDate, todayISO, weekdayISO } from '../../lib/dates.js'
import { leadDaysForHours } from '../../lib/preparation.js'
import {
  formatMinute,
  holidayDateSet,
  isWorkingDay,
  loadHolidays,
  normalizeWorkingDays,
  serializeHoliday,
} from '../../lib/shopSchedule.js'

export const ACTIVE_RESERVATION_STATUSES = ['RESERVED', 'CONFIRMED']
export const HOLDING_CUSTOM_REQUEST_STATUSES = [
  'NEW',
  'UNDER_REVIEW',
  'INFO_REQUESTED',
  'QUOTATION_PREPARED',
  'QUOTE_SENT',
  'REVISION_REQUESTED',
  'APPROVED',
]
export const MIN_HOLD_MINUTES = 5
export const MAX_HOLD_MINUTES = 1440
export const DEFAULT_HOLD_MINUTES = 30

const ORDER_STATUS_GROUPS = {
  PAYMENT_REVIEW: 'pending',
  AWAITING_BALANCE: 'confirmed',
  ON_HOLD: 'confirmed',
  CONFIRMED: 'confirmed',
  PREPARING: 'confirmed',
  READY: 'confirmed',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  REFUNDED: 'cancelled',
}

export function pickupHoldMinutes(shop) {
  const value = Number(shop?.pickupHoldMinutes)
  if (!Number.isFinite(value)) return DEFAULT_HOLD_MINUTES
  return Math.min(MAX_HOLD_MINUTES, Math.max(MIN_HOLD_MINUTES, Math.round(value)))
}

export function reservationExpiry(shop, now = new Date()) {
  return new Date(now.getTime() + pickupHoldMinutes(shop) * 60_000)
}

export function pickupStatusGroup(status) {
  return ORDER_STATUS_GROUPS[status] ?? 'pending'
}

export function pickupTimeLabel(window) {
  if (!window) return 'Window not set'
  return `${formatMinute(window.startMinute)} – ${formatMinute(window.endMinute)}`
}

/** Release abandoned holds whose payment proof never arrived. */
export async function releaseExpiredPickupReservations(
  client = prisma,
  { shopId, date = null } = {},
) {
  const result = await client.pickupReservation.updateMany({
    where: {
      ...(shopId ? { shopId } : {}),
      ...(date ? { pickupDate: date } : {}),
      status: 'RESERVED',
      expiresAt: { lte: new Date() },
    },
    data: { status: 'RELEASED' },
  })
  return result.count
}

/**
 * Serialise capacity checks and writes for one shop, channel and date.
 * The advisory lock belongs to the current database transaction, so PostgreSQL
 * releases it automatically on commit, rollback or a dropped connection. The
 * window row lock is kept as the shared row-level lock for that slot.
 */
export async function acquireSlotBookingLock(
  client,
  { shopId, channel = 'PICKUP', dateISO, windowId = null },
) {
  if (!client || typeof client.$queryRaw !== 'function') return
  const key = `booking:${channel}:${shopId}:${dateISO}`
  await client.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))::text AS locked`
  if (windowId) {
    await client.$queryRaw`SELECT "id" FROM "pickup_windows" WHERE "id" = ${windowId} AND "shopId" = ${shopId} FOR UPDATE`
  }
}

export function effectiveCapacity(window, override) {
  const capacity = override?.capacity ?? window.capacity
  return Math.max(0, Number(capacity) || 0)
}

export function isWindowOpenOn(window, override) {
  return Boolean(window.isActive) && (override?.isActive ?? true)
}

/** A window as the studio sees it for one date (or the recurring template). */
export function serializePickupWindow(window, override = null) {
  const capacity = effectiveCapacity(window, override)
  return {
    id: window.id,
    label: window.label,
    startMinute: window.startMinute,
    endMinute: window.endMinute,
    timeLabel: pickupTimeLabel(window),
    capacity,
    baseCapacity: window.capacity,
    capacityOverridden: override?.capacity != null,
    isActive: Boolean(window.isActive),
    isOpenOnDate: isWindowOpenOn(window, override),
    hasOverride: Boolean(override),
    position: window.position,
    deliveryCapacity: window.deliveryCapacity ?? 0,
    deliveryEnabled: Boolean(window.deliveryEnabled),
  }
}

/**
 * Load a window for a date, optionally taking a row lock so concurrent
 * checkouts for the same window serialise their capacity checks.
 */
export async function loadPickupSlot(
  client,
  shop,
  { dateISO, windowId, lock = false },
) {
  const date = isoToDate(dateISO)
  if (!date) throw ApiError.badRequest('INVALID_PICKUP_DATE', 'Choose a valid pickup date.')

  const window = await client.pickupWindow.findFirst({
    where: { id: windowId, shopId: shop.id },
  })
  if (!window) {
    throw ApiError.badRequest('PICKUP_WINDOW_NOT_FOUND', 'That pickup window is not available.')
  }

  if (lock) {
    await acquireSlotBookingLock(client, {
      shopId: shop.id,
      channel: 'PICKUP',
      dateISO,
      windowId: window.id,
    })
  }

  const override = await client.pickupSlotOverride.findUnique({
    where: { shopId_date_windowId: { shopId: shop.id, date, windowId: window.id } },
  })

  return { date, window, override }
}

async function countReservations(
  client,
  shopId,
  iso,
  windowId = null,
  excludeOrderId = null,
) {
  return client.pickupReservation.count({
    where: {
      shopId,
      pickupDate: isoToDate(iso),
      ...(windowId ? { windowId } : {}),
      ...(excludeOrderId ? { orderId: { not: excludeOrderId } } : {}),
      status: { in: ACTIVE_RESERVATION_STATUSES },
    },
  })
}

async function loadCustomRequestHolds(client, shopId, fromDate, toDate) {
  if (typeof client.customCakeRequest?.findMany !== 'function') return []
  return client.customCakeRequest.findMany({
    where: {
      shopId,
      pickupDate: { gte: fromDate, lte: toDate },
      status: { in: HOLDING_CUSTOM_REQUEST_STATUSES },
    },
    select: { id: true, pickupDate: true, pickupWindow: true },
  })
}

/**
 * Validate that a pickup slot still has room. Call inside a transaction and
 * with `lock: true` when the result is followed by a reservation write.
 */
export async function assertPickupCapacity(
  client,
  shop,
  {
    dateISO,
    windowId,
    lock = false,
    label = 'Pickup',
    excludeOrderId = null,
    excludeRequestId = null,
  },
) {
  // Lock the whole day first so two different windows cannot both take the
  // last remaining daily place. Expired holds are released only after the lock
  // is held, and only for this date to avoid conflicts with other dates.
  const { date, window, override } = await loadPickupSlot(client, shop, {
    dateISO,
    windowId,
    lock,
  })
  await releaseExpiredPickupReservations(client, { shopId: shop.id, date })

  if (!isWindowOpenOn(window, override)) {
    throw ApiError.conflict(
      'PICKUP_WINDOW_CLOSED',
      'That pickup window is not available on the selected date.',
      { suggestions: ['Try another window on the same date.', 'Pick the next open working day.'] },
    )
  }

  const capacity = effectiveCapacity(window, override)
  if (capacity <= 0) {
    throw ApiError.conflict('PICKUP_FULL', `${label} is fully booked for that window.`)
  }

  const customHolds = (await loadCustomRequestHolds(client, shop.id, date, date)).filter(
    (hold) => !excludeRequestId || hold.id !== excludeRequestId,
  )
  const slotHolds = customHolds.filter((hold) => hold.pickupWindow === window.label).length
  const reserved =
    (await countReservations(client, shop.id, dateISO, window.id, excludeOrderId)) + slotHolds
  if (reserved >= capacity) {
    throw ApiError.conflict(
      'PICKUP_FULL',
      `${label} is fully booked for that window. Please choose another.`,
      { suggestions: ['Try another window on the same date.', 'Choose a later date with more room.'] },
    )
  }

  const dailyCapacity = Number(shop.pickupDailyCapacity)
  let dailyReserved = null
  if (Number.isFinite(dailyCapacity) && dailyCapacity > 0) {
    dailyReserved =
      (await countReservations(client, shop.id, dateISO, null, excludeOrderId)) +
      customHolds.length
    if (dailyReserved >= dailyCapacity) {
      throw ApiError.conflict(
        'PICKUP_DAY_FULL',
        `${label} is fully booked for that day. Please choose another date.`,
      )
    }
  }

  return {
    date,
    dateISO,
    window,
    override,
    capacity,
    reserved,
    remaining: Math.max(0, capacity - reserved),
    dailyCapacity: dailyCapacity > 0 ? dailyCapacity : null,
    dailyReserved,
    dailyRemaining:
      dailyCapacity > 0 ? Math.max(0, dailyCapacity - dailyReserved) : null,
  }
}

export async function createPickupReservation(
  client,
  shop,
  { pickupDate, windowId, orderId, status = 'RESERVED' },
) {
  return client.pickupReservation.create({
    data: {
      shopId: shop.id,
      pickupDate,
      windowId,
      orderId,
      status,
      expiresAt: status === 'CONFIRMED' ? null : reservationExpiry(shop),
    },
  })
}

/**
 * Submitting payment proof keeps the slot while the bakery reviews it. If the
 * hold already expired, the slot is re-booked when it is still free; otherwise
 * the customer is asked to pick another window.
 */
async function lockPickupReservationRow(client, id) {
  if (client && typeof client.$queryRaw === 'function') {
    await client.$queryRaw`SELECT "id" FROM "pickup_reservations" WHERE "id" = ${id} FOR UPDATE`
  }
}

async function lockCurrentPickupReservation(client, shop, order) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const seen = await client.pickupReservation.findUnique({ where: { orderId: order.id } })
    if (!seen || seen.status === 'CONFIRMED') return { reservation: seen, dateISO: null }
    const dateISO = dateToISO(order.pickupDate ?? seen.pickupDate)
    // Take the slot/day lock before the reservation row. Every flow uses this
    // order, so expiry releases cannot deadlock with a proof or confirmation.
    await acquireSlotBookingLock(client, {
      shopId: shop.id,
      channel: 'PICKUP',
      dateISO,
      windowId: seen.windowId,
    })
    await lockPickupReservationRow(client, seen.id)
    const reservation = await client.pickupReservation.findUnique({ where: { id: seen.id } })
    if (!reservation) return { reservation: null, dateISO: null }
    if (reservation.status === 'CONFIRMED') return { reservation, dateISO: null }
    const currentISO = dateToISO(order.pickupDate ?? reservation.pickupDate)
    if (reservation.windowId === seen.windowId && currentISO === dateISO) {
      return { reservation, dateISO }
    }
  }
  throw ApiError.conflict(
    'SLOT_BUSY',
    'This booking changed while you were updating it. Please try again.',
  )
}

export async function holdPickupForProof(client, shop, order) {
  const { reservation, dateISO } = await lockCurrentPickupReservation(client, shop, order)
  if (!reservation || reservation.status === 'CONFIRMED') return reservation

  const expired =
    reservation.status === 'RESERVED' &&
    reservation.expiresAt != null &&
    reservation.expiresAt <= new Date()
  if (expired) {
    await client.pickupReservation.update({
      where: { id: reservation.id },
      data: { status: 'RELEASED' },
    })
  }

  if (reservation.status === 'RELEASED' || expired) {
    await assertPickupCapacity(client, shop, {
      dateISO,
      windowId: reservation.windowId,
      lock: true,
      excludeOrderId: order.id,
    })
  }

  // The review is time-boxed too: a proof nobody verifies must not hold the
  // slot forever, so the hold is renewed for one more policy window.
  return client.pickupReservation.update({
    where: { id: reservation.id },
    data: { status: 'RESERVED', expiresAt: reservationExpiry(shop) },
  })
}

export async function releasePickupForOrder(client, orderId) {
  await client.pickupReservation.updateMany({
    where: { orderId },
    data: { status: 'RELEASED' },
  })
}

/**
 * A rejected payment proof gives up only an unpaid hold. A confirmed order
 * keeps its slot because the advance has already been verified.
 */
export async function releasePickupHoldForOrder(client, orderId) {
  await client.pickupReservation.updateMany({
    where: { orderId, status: 'RESERVED' },
    data: { status: 'RELEASED' },
  })
}

/**
 * Confirmation re-checks capacity when an unpaid hold already expired, then
 * clears the expiry. Throws `PICKUP_FULL` if the slot was taken meanwhile.
 */
export async function confirmPickupForOrder(client, shop, order) {
  const { reservation, dateISO } = await lockCurrentPickupReservation(client, shop, order)
  if (!reservation) return null
  if (reservation.status === 'CONFIRMED' && reservation.expiresAt == null) return reservation

  const expired =
    reservation.status === 'RESERVED' &&
    reservation.expiresAt != null &&
    reservation.expiresAt <= new Date()
  if (expired) {
    await client.pickupReservation.update({
      where: { id: reservation.id },
      data: { status: 'RELEASED' },
    })
  }

  if (reservation.status === 'RELEASED' || expired) {
    await assertPickupCapacity(client, shop, {
      dateISO,
      windowId: reservation.windowId,
      lock: true,
      excludeOrderId: order.id,
    })
  }

  return client.pickupReservation.update({
    where: { id: reservation.id },
    data: { status: 'CONFIRMED', expiresAt: null },
  })
}

export async function loadPickupOverrides(shopId, dates, client = prisma) {
  if (!dates.length) return new Map()
  const overrides = await client.pickupSlotOverride.findMany({
    where: { shopId, date: { in: dates.map(isoToDate) } },
  })
  return new Map(
    overrides.map((override) => [
      `${dateToISO(override.date)}:${override.windowId}`,
      override,
    ]),
  )
}

/**
 * The customer-facing pickup book: open days with per-slot and per-day
 * remaining capacity, after expired holds are released.
 */
export async function getPickupDays(
  shop,
  limit = 10,
  client = prisma,
  preparationHours = 0,
) {
  await releaseExpiredPickupReservations(client, { shopId: shop.id })

  const leadDays = Math.max(shop.preparationLeadDays, leadDaysForHours(preparationHours))
  const today = todayISO(shop.timezone)
  const startISO = addDaysISO(today, leadDays)
  const endISO = addDaysISO(today, shop.maxAdvanceDays)
  const [windows, holidays] = await Promise.all([
    client.pickupWindow.findMany({
      where: { shopId: shop.id },
      orderBy: { position: 'asc' },
    }),
    holidayDateSet(shop.id, startISO, endISO, client),
  ])

  const activeWindows = windows.filter((window) => window.isActive)
  if (activeWindows.length === 0) return []

  const dates = []
  for (let offset = leadDays; offset <= shop.maxAdvanceDays; offset += 1) {
    const iso = addDaysISO(today, offset)
    if (!iso || iso > endISO) break
    if (!isWorkingDay(shop, iso, holidays)) continue
    dates.push(iso)
    if (dates.length >= limit) break
  }
  if (dates.length === 0) return []

  const from = dates[0]
  const to = dates[dates.length - 1]
  const [overrides, reservations, customHolds] = await Promise.all([
    loadPickupOverrides(shop.id, dates, client),
    client.pickupReservation.findMany({
      where: {
        shopId: shop.id,
        pickupDate: { gte: isoToDate(from), lte: isoToDate(to) },
        status: { in: ACTIVE_RESERVATION_STATUSES },
      },
      select: { pickupDate: true, windowId: true },
    }),
    loadCustomRequestHolds(client, shop.id, isoToDate(from), isoToDate(to)),
  ])

  const slotCounts = new Map()
  const dayCounts = new Map()
  for (const reservation of reservations) {
    const iso = dateToISO(reservation.pickupDate)
    slotCounts.set(`${iso}:${reservation.windowId}`, (slotCounts.get(`${iso}:${reservation.windowId}`) ?? 0) + 1)
    dayCounts.set(iso, (dayCounts.get(iso) ?? 0) + 1)
  }
  const windowIdByLabel = new Map(activeWindows.map((window) => [window.label, window.id]))
  for (const hold of customHolds) {
    const iso = dateToISO(hold.pickupDate)
    dayCounts.set(iso, (dayCounts.get(iso) ?? 0) + 1)
    const matchedWindowId = windowIdByLabel.get(hold.pickupWindow)
    if (matchedWindowId) {
      const key = `${iso}:${matchedWindowId}`
      slotCounts.set(key, (slotCounts.get(key) ?? 0) + 1)
    }
  }

  const dailyCapacity = Number(shop.pickupDailyCapacity)
  const hasDailyCap = Number.isFinite(dailyCapacity) && dailyCapacity > 0

  return dates.map((iso) => {
    const dayReserved = dayCounts.get(iso) ?? 0
    const dayLeft = hasDailyCap ? Math.max(0, dailyCapacity - dayReserved) : null
    const slots = activeWindows
      .map((window) => {
        const override = overrides.get(`${iso}:${window.id}`) ?? null
        if (!isWindowOpenOn(window, override)) return null
        const capacity = effectiveCapacity(window, override)
        const reserved = slotCounts.get(`${iso}:${window.id}`) ?? 0
        const left = Math.max(0, capacity - reserved)
        const dayOpen = !hasDailyCap || dayLeft > 0
        return {
          id: window.id,
          label: window.label,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
          timeLabel: pickupTimeLabel(window),
          capacity,
          reserved,
          left,
          available: left > 0 && dayOpen,
        }
      })
      .filter(Boolean)

    return {
      date: iso,
      slots,
      dayCapacity: hasDailyCap ? dailyCapacity : null,
      dayReserved,
      dayLeft,
      available: slots.some((slot) => slot.available),
    }
  })
}

/** Date range for a calendar view. Weeks start on Monday. */
export function calendarRange(view, anchorISO) {
  const anchor = isoToDate(anchorISO) ? anchorISO : dateToISO(new Date())
  if (view === 'day') return { from: anchor, to: anchor }
  if (view === 'week') {
    const offset = (weekdayISO(anchor) + 6) % 7
    const from = addDaysISO(anchor, -offset)
    return { from, to: addDaysISO(from, 6) }
  }
  const [year, month] = anchor.split('-').map(Number)
  const first = `${year}-${String(month).padStart(2, '0')}-01`
  const last = dateToISO(new Date(Date.UTC(year, month, 0)))
  return { from: first, to: last }
}

export function eachDateISO(from, to) {
  const dates = []
  let cursor = from
  while (cursor && cursor <= to) {
    dates.push(cursor)
    cursor = addDaysISO(cursor, 1)
  }
  return dates
}

/**
 * Booking calendar for the studio: pickup orders, slot utilisation, blocked
 * dates and status counts for a day, week or month.
 */
export async function getPickupCalendar(shop, { view = 'week', date } = {}, client = prisma) {
  await releaseExpiredPickupReservations(client, { shopId: shop.id })

  const anchor = date && isoToDate(date) ? date : todayISO(shop.timezone)
  const { from, to } = calendarRange(view, anchor)
  const dates = eachDateISO(from, to)

  const [windows, overrides, holidays, reservations, orders] = await Promise.all([
    client.pickupWindow.findMany({
      where: { shopId: shop.id },
      orderBy: [{ isActive: 'desc' }, { position: 'asc' }, { label: 'asc' }],
    }),
    loadPickupOverrides(shop.id, dates, client),
    loadHolidays(shop.id, { from, to, client }),
    client.pickupReservation.findMany({
      where: {
        shopId: shop.id,
        pickupDate: { gte: isoToDate(from), lte: isoToDate(to) },
        status: { in: ACTIVE_RESERVATION_STATUSES },
      },
      select: { pickupDate: true, windowId: true },
    }),
    client.order.findMany({
      where: {
        shopId: shop.id,
        fulfilment: 'PICKUP',
        pickupDate: { gte: isoToDate(from), lte: isoToDate(to) },
      },
      select: {
        id: true,
        code: true,
        status: true,
        paymentStatus: true,
        customerName: true,
        customerPhone: true,
        pickupDate: true,
        pickupWindowId: true,
        totalPaise: true,
        paidPaise: true,
        placedAt: true,
        _count: { select: { items: true } },
      },
      orderBy: [{ pickupDate: 'asc' }, { placedAt: 'asc' }],
    }),
  ])

  const windowById = new Map(windows.map((window) => [window.id, window]))
  const slotCounts = new Map()
  const reservationDayCounts = new Map()
  for (const reservation of reservations) {
    const iso = dateToISO(reservation.pickupDate)
    const key = `${iso}:${reservation.windowId}`
    slotCounts.set(key, (slotCounts.get(key) ?? 0) + 1)
    reservationDayCounts.set(iso, (reservationDayCounts.get(iso) ?? 0) + 1)
  }

  const ordersByDate = new Map()
  for (const order of orders) {
    const iso = dateToISO(order.pickupDate)
    if (!ordersByDate.has(iso)) ordersByDate.set(iso, [])
    ordersByDate.get(iso).push(order)
  }

  const holidayByDate = new Map(holidays.map((holiday) => [dateToISO(holiday.date), holiday]))
  const dailyCapacity = Number(shop.pickupDailyCapacity)
  const hasDailyCap = Number.isFinite(dailyCapacity) && dailyCapacity > 0
  const workingDays = normalizeWorkingDays(shop.workingDays)
  const daySummary = { pending: 0, confirmed: 0, completed: 0, cancelled: 0, orders: orders.length }

  const days = dates.map((iso) => {
    const holiday = holidayByDate.get(iso) ?? null
    const dayOrders = ordersByDate.get(iso) ?? []
    const counts = { pending: 0, confirmed: 0, completed: 0, cancelled: 0 }
    for (const order of dayOrders) counts[pickupStatusGroup(order.status)] += 1
    for (const key of Object.keys(daySummary)) {
      if (key !== 'orders') daySummary[key] += counts[key]
    }

    const dayReserved = reservationDayCounts.get(iso) ?? 0
    const dayLeft = hasDailyCap ? Math.max(0, dailyCapacity - dayReserved) : null

    const slots = windows.map((window) => {
      const override = overrides.get(`${iso}:${window.id}`) ?? null
      const capacity = effectiveCapacity(window, override)
      const reserved = slotCounts.get(`${iso}:${window.id}`) ?? 0
      return {
        ...serializePickupWindow(window, override),
        reserved,
        left: Math.max(0, capacity - reserved),
      }
    })

    return {
      date: iso,
      isWorkingDay: workingDays.includes(weekdayISO(iso)),
      isHoliday: Boolean(holiday),
      holiday: holiday ? serializeHoliday(holiday) : null,
      isPast: iso < todayISO(shop.timezone),
      slots,
      dayCapacity: hasDailyCap ? dailyCapacity : null,
      dayReserved,
      dayLeft,
      counts,
      orders: dayOrders.map((order) => {
        const window = order.pickupWindowId ? windowById.get(order.pickupWindowId) : null
        return {
          id: order.id,
          code: order.code,
          status: order.status,
          statusGroup: pickupStatusGroup(order.status),
          paymentStatus: order.paymentStatus,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          pickupTime: window ? pickupTimeLabel(window) : null,
          pickupWindowId: order.pickupWindowId,
          items: order._count.items,
          totalPaise: order.totalPaise,
          paidPaise: order.paidPaise,
          placedAt: order.placedAt,
        }
      }),
    }
  })

  return {
    view,
    anchor,
    from,
    to,
    today: todayISO(shop.timezone),
    policy: {
      pickupHoldMinutes: pickupHoldMinutes(shop),
      pickupDailyCapacity: hasDailyCap ? dailyCapacity : null,
      preparationLeadDays: shop.preparationLeadDays,
      maxAdvanceDays: shop.maxAdvanceDays,
      workingDays,
    },
    windows: windows.map((window) => serializePickupWindow(window)),
    summary: daySummary,
    days,
  }
}
