import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, dateToISO, isoToDate, todayISO } from '../../lib/dates.js'
import { leadDaysForHours } from '../../lib/preparation.js'
import { formatMinute, holidayDateSet, isWorkingDay } from '../../lib/shopSchedule.js'
import {
  ACTIVE_RESERVATION_STATUSES,
  acquireSlotBookingLock,
  reservationExpiry,
} from '../pickup/service.js'

const PINCODE_PATTERN = /^\d{6}$/

export function normalizePincode(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, 6)
}

export function isValidPincode(value) {
  return PINCODE_PATTERN.test(normalizePincode(value))
}

export function deliveryEtaLabel(minutes) {
  const total = Math.max(0, Number(minutes) || 0)
  const hours = Math.floor(total / 60)
  const remainder = total % 60

  if (hours === 0) return `${total} minutes`
  if (remainder === 0) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`
  return `${hours} hr ${remainder} min`
}

export function serializeDeliveryZone(zone) {
  if (!zone) return null
  return {
    id: zone.id,
    pincode: zone.pincode,
    area: zone.area,
    feePaise: zone.feePaise,
    minOrderPaise: zone.minOrderPaise,
    freeAbovePaise: zone.freeAbovePaise,
    etaMinutes: zone.etaMinutes,
    etaLabel: deliveryEtaLabel(zone.etaMinutes),
    preparationLeadDays: zone.preparationLeadDays,
    isActive: zone.isActive,
  }
}

export function deliveryCharge(zone, merchandisePaise) {
  if (!zone) return { feePaise: 0, meetsMinimum: false, minimumShortfallPaise: 0 }
  const meetsMinimum = merchandisePaise >= zone.minOrderPaise
  const free = zone.freeAbovePaise !== null && merchandisePaise >= zone.freeAbovePaise
  return {
    feePaise: free ? 0 : zone.feePaise,
    meetsMinimum,
    minimumShortfallPaise: Math.max(0, zone.minOrderPaise - merchandisePaise),
    free,
  }
}

export async function findDeliveryZone(shopId, pincode, client = prisma) {
  if (!isValidPincode(pincode)) return null
  return client.deliveryZone.findFirst({
    where: { shopId, pincode: normalizePincode(pincode), isActive: true },
  })
}

export async function releaseExpiredDeliveryReservations(
  client = prisma,
  { shopId, date = null } = {},
) {
  const result = await client.deliveryReservation.updateMany({
    where: {
      ...(shopId ? { shopId } : {}),
      ...(date ? { deliveryDate: date } : {}),
      status: 'RESERVED',
      expiresAt: { lte: new Date() },
    },
    data: { status: 'RELEASED' },
  })
  return result.count
}

export function deliveryWindowOpen(window) {
  return Boolean(window?.isActive && window?.deliveryEnabled && window.deliveryCapacity > 0)
}

async function countDeliveryReservations(client, shopId, iso, windowId = null, excludeOrderId = null) {
  return client.deliveryReservation.count({
    where: {
      shopId,
      deliveryDate: isoToDate(iso),
      ...(windowId ? { windowId } : {}),
      ...(excludeOrderId ? { orderId: { not: excludeOrderId } } : {}),
      status: { in: ACTIVE_RESERVATION_STATUSES },
    },
  })
}

/**
 * Validate one delivery slot inside the checkout or reschedule transaction.
 * Delivery has independent capacity from pickup, even though both use the same
 * time windows.
 */
export async function assertDeliveryCapacity(
  client,
  shop,
  { dateISO, windowId, lock = false, label = 'Delivery', excludeOrderId = null },
) {
  const date = isoToDate(dateISO)
  if (!date) throw ApiError.badRequest('INVALID_DELIVERY_DATE', 'Choose a valid delivery date.')
  if (lock) {
    // Same lock order as pickup: whole day first, then the window row.
    await acquireSlotBookingLock(client, {
      shopId: shop.id,
      channel: 'DELIVERY',
      dateISO,
      windowId,
    })
  }
  const window = await client.pickupWindow.findFirst({
    where: { id: windowId, shopId: shop.id },
  })
  if (!window || !deliveryWindowOpen(window)) {
    throw ApiError.conflict(
      'DELIVERY_WINDOW_CLOSED',
      'That delivery window is not open on the selected date.',
      { suggestions: ['Try another delivery window.', 'Switch the order to studio pickup.'] },
    )
  }
  await releaseExpiredDeliveryReservations(client, { shopId: shop.id, date })

  const capacity = Math.max(0, Number(window.deliveryCapacity) || 0)
  const reserved = await countDeliveryReservations(
    client,
    shop.id,
    dateISO,
    window.id,
    excludeOrderId,
  )
  if (reserved >= capacity) {
    throw ApiError.conflict('DELIVERY_FULL', `${label} is fully booked for that window.`, {
      suggestions: ['Try another delivery window.', 'Choose a later date with more room.'],
    })
  }

  const dailyCapacity = Number(shop.deliveryDailyCapacity)
  let dailyReserved = null
  if (Number.isFinite(dailyCapacity) && dailyCapacity > 0) {
    dailyReserved = await countDeliveryReservations(client, shop.id, dateISO, null, excludeOrderId)
    if (dailyReserved >= dailyCapacity) {
      throw ApiError.conflict(
        'DELIVERY_DAY_FULL',
        `${label} is fully booked for that day. Please choose another date.`,
        { suggestions: ['Choose another delivery date.', 'Switch the order to studio pickup.'] },
      )
    }
  }

  return {
    date,
    dateISO,
    window,
    capacity,
    reserved,
    remaining: Math.max(0, capacity - reserved),
    dailyCapacity: dailyCapacity > 0 ? dailyCapacity : null,
    dailyReserved,
    dailyRemaining:
      dailyCapacity > 0 ? Math.max(0, dailyCapacity - dailyReserved) : null,
  }
}

export async function createDeliveryReservation(
  client,
  shop,
  { deliveryDate, windowId, orderId, status = 'RESERVED' },
) {
  return client.deliveryReservation.create({
    data: {
      shopId: shop.id,
      deliveryDate,
      windowId,
      orderId,
      status,
      expiresAt: status === 'CONFIRMED' ? null : reservationExpiry(shop),
    },
  })
}

async function lockDeliveryReservationRow(client, id) {
  if (client && typeof client.$queryRaw === 'function') {
    await client.$queryRaw`SELECT "id" FROM "delivery_reservations" WHERE "id" = ${id} FOR UPDATE`
  }
}

async function lockCurrentDeliveryReservation(client, shop, order) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const seen = await client.deliveryReservation.findUnique({ where: { orderId: order.id } })
    if (!seen || seen.status === 'CONFIRMED') return { reservation: seen, dateISO: null }
    const dateISO = dateToISO(order.deliveryDate ?? seen.deliveryDate)
    await acquireSlotBookingLock(client, {
      shopId: shop.id,
      channel: 'DELIVERY',
      dateISO,
      windowId: seen.windowId,
    })
    await lockDeliveryReservationRow(client, seen.id)
    const reservation = await client.deliveryReservation.findUnique({
      where: { id: seen.id },
    })
    if (!reservation) return { reservation: null, dateISO: null }
    if (reservation.status === 'CONFIRMED') return { reservation, dateISO: null }
    const currentISO = dateToISO(order.deliveryDate ?? reservation.deliveryDate)
    if (reservation.windowId === seen.windowId && currentISO === dateISO) {
      return { reservation, dateISO }
    }
  }
  throw ApiError.conflict(
    'SLOT_BUSY',
    'This booking changed while you were updating it. Please try again.',
  )
}

export async function holdDeliveryForProof(client, shop, order) {
  const { reservation, dateISO } = await lockCurrentDeliveryReservation(client, shop, order)
  if (!reservation || reservation.status === 'CONFIRMED') return reservation

  const expired =
    reservation.status === 'RESERVED' &&
    reservation.expiresAt != null &&
    reservation.expiresAt <= new Date()
  if (expired) {
    await client.deliveryReservation.update({
      where: { id: reservation.id },
      data: { status: 'RELEASED' },
    })
  }

  if (reservation.status === 'RELEASED' || expired) {
    await assertDeliveryCapacity(client, shop, {
      dateISO,
      windowId: reservation.windowId,
      lock: true,
      excludeOrderId: order.id,
    })
  }

  return client.deliveryReservation.update({
    where: { id: reservation.id },
    data: { status: 'RESERVED', expiresAt: reservationExpiry(shop) },
  })
}

export async function releaseDeliveryForOrder(client, orderId) {
  await client.deliveryReservation.updateMany({
    where: { orderId },
    data: { status: 'RELEASED' },
  })
}

export async function releaseDeliveryHoldForOrder(client, orderId) {
  await client.deliveryReservation.updateMany({
    where: { orderId, status: 'RESERVED' },
    data: { status: 'RELEASED' },
  })
}

export async function confirmDeliveryForOrder(client, shop, order) {
  const { reservation, dateISO } = await lockCurrentDeliveryReservation(client, shop, order)
  if (!reservation) return null
  if (reservation.status === 'CONFIRMED' && reservation.expiresAt == null) return reservation

  const expired =
    reservation.status === 'RESERVED' &&
    reservation.expiresAt != null &&
    reservation.expiresAt <= new Date()
  if (expired) {
    await client.deliveryReservation.update({
      where: { id: reservation.id },
      data: { status: 'RELEASED' },
    })
  }

  if (reservation.status === 'RELEASED' || expired) {
    await assertDeliveryCapacity(client, shop, {
      dateISO,
      windowId: reservation.windowId,
      lock: true,
      excludeOrderId: order.id,
    })
  }

  return client.deliveryReservation.update({
    where: { id: reservation.id },
    data: { status: 'CONFIRMED', expiresAt: null },
  })
}

/**
 * The customer-facing delivery book: open days with per-slot and per-day
 * remaining capacity, after expired holds are released.
 */
export async function getDeliveryDays(
  shop,
  zone,
  limit = 10,
  client = prisma,
  preparationHours = 0,
) {
  if (!zone) return []
  await releaseExpiredDeliveryReservations(client, { shopId: shop.id })

  const today = todayISO(shop.timezone)
  const leadDays = Math.max(
    shop.preparationLeadDays,
    zone.preparationLeadDays,
    leadDaysForHours(preparationHours),
  )
  const startISO = addDaysISO(today, leadDays)
  const endISO = addDaysISO(today, shop.maxAdvanceDays)
  const [windows, holidays] = await Promise.all([
    client.pickupWindow.findMany({
      where: { shopId: shop.id, isActive: true },
      orderBy: { position: 'asc' },
    }),
    holidayDateSet(shop.id, startISO || today, endISO, client),
  ])

  const openWindows = windows.filter(deliveryWindowOpen)
  if (openWindows.length === 0) return []

  const dates = []
  for (let offset = leadDays; offset <= shop.maxAdvanceDays; offset += 1) {
    if (dates.length >= limit) break
    const iso = addDaysISO(today, offset)
    if (!iso || iso > endISO) break
    if (!isWorkingDay(shop, iso, holidays)) continue
    dates.push(iso)
  }
  if (dates.length === 0) return []

  const reservations = await client.deliveryReservation.findMany({
    where: {
      shopId: shop.id,
      deliveryDate: {
        gte: isoToDate(dates[0]),
        lte: isoToDate(dates[dates.length - 1]),
      },
      status: { in: ACTIVE_RESERVATION_STATUSES },
    },
    select: { deliveryDate: true, windowId: true },
  })

  const slotCounts = new Map()
  const dayCounts = new Map()
  for (const reservation of reservations) {
    const iso = dateToISO(reservation.deliveryDate)
    slotCounts.set(
      `${iso}:${reservation.windowId}`,
      (slotCounts.get(`${iso}:${reservation.windowId}`) ?? 0) + 1,
    )
    dayCounts.set(iso, (dayCounts.get(iso) ?? 0) + 1)
  }

  const dailyCapacity = Number(shop.deliveryDailyCapacity)
  const hasDailyCap = Number.isFinite(dailyCapacity) && dailyCapacity > 0

  return dates.map((iso) => {
    const dayReserved = dayCounts.get(iso) ?? 0
    const dayLeft = hasDailyCap ? Math.max(0, dailyCapacity - dayReserved) : null
    const slots = openWindows
      .map((window) => {
        const capacity = Math.max(0, Number(window.deliveryCapacity) || 0)
        const reserved = slotCounts.get(`${iso}:${window.id}`) ?? 0
        const left = Math.max(0, capacity - reserved)
        return {
          id: window.id,
          label: window.label,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
          timeLabel: `${formatMinute(window.startMinute)} – ${formatMinute(window.endMinute)}`,
          capacity,
          reserved,
          left,
          available: left > 0 && (!hasDailyCap || dayLeft > 0),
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


export function deliverySummary(zone, merchandisePaise) {
  const charge = deliveryCharge(zone, merchandisePaise)
  return {
    serviceable: true,
    available: true,
    code: charge.meetsMinimum ? 'DELIVERY_AVAILABLE' : 'DELIVERY_MIN_ORDER',
    message: charge.meetsMinimum
      ? `We deliver to ${zone.area}.`
      : `Delivery to ${zone.area} starts at ₹${Math.round(zone.minOrderPaise / 100).toLocaleString('en-IN')}.`,
    ...charge,
    zone: serializeDeliveryZone(zone),
  }
}

export async function resolveDelivery(shop, pincode, merchandisePaise, client = prisma) {
  const normalized = normalizePincode(pincode)
  if (!isValidPincode(normalized)) {
    return {
      serviceable: false,
      available: false,
      code: 'DELIVERY_PINCODE_INVALID',
      message: 'Enter a valid 6-digit PIN code.',
    }
  }

  const zone = await findDeliveryZone(shop.id, normalized, client)
  if (!zone) {
    return {
      serviceable: false,
      available: false,
      code: 'DELIVERY_UNAVAILABLE',
      message: `We do not deliver to ${normalized} yet. Pickup from the studio is always available.`,
    }
  }

  return deliverySummary(zone, merchandisePaise)
}
