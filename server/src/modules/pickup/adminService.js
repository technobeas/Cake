import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { isoToDate, todayISO, weekdayISO } from '../../lib/dates.js'
import {
  loadHolidays,
  normalizeWorkingDays,
  serializeHoliday,
} from '../../lib/shopSchedule.js'
import {
  DEFAULT_HOLD_MINUTES,
  MAX_HOLD_MINUTES,
  MIN_HOLD_MINUTES,
  effectiveCapacity,
  getPickupCalendar,
  loadPickupOverrides,
  pickupHoldMinutes,
  pickupTimeLabel,
  releaseExpiredPickupReservations,
  serializePickupWindow,
} from './service.js'

function parseDeliveryDailyCapacity(raw) {
  if (raw == null || raw === '' || Number(raw) === 0) return null
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > 500) {
    throw ApiError.badRequest(
      'INVALID_DELIVERY_DAILY_CAPACITY',
      'The daily delivery capacity must be between 1 and 500, or blank for no cap.',
    )
  }
  return value
}

function assertWindowTimes(startMinute, endMinute) {
  if (startMinute >= endMinute) {
    throw ApiError.badRequest(
      'INVALID_WINDOW_TIME',
      'The pickup window must start before it ends.',
    )
  }
}

function windowPayload(body, existing = null) {
  const startMinute = body.startMinute ?? existing?.startMinute
  const endMinute = body.endMinute ?? existing?.endMinute
  assertWindowTimes(Number(startMinute), Number(endMinute))
  return {
    label: body.label?.trim() ?? existing?.label,
    startMinute: Number(startMinute),
    endMinute: Number(endMinute),
    capacity: body.capacity != null ? Number(body.capacity) : (existing?.capacity ?? 4),
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : (existing?.isActive ?? true),
    position: body.position != null ? Number(body.position) : (existing?.position ?? 0),
    deliveryCapacity:
      body.deliveryCapacity != null
        ? Number(body.deliveryCapacity)
        : (existing?.deliveryCapacity ?? 2),
    deliveryEnabled:
      body.deliveryEnabled !== undefined
        ? Boolean(body.deliveryEnabled)
        : (existing?.deliveryEnabled ?? true),
  }
}

async function assertLabelFree(shopId, label, excludeId = null, client = prisma) {
  const clash = await client.pickupWindow.findFirst({
    where: {
      shopId,
      label,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  })
  if (clash) {
    throw ApiError.conflict('WINDOW_LABEL_TAKEN', 'Another pickup window already uses that name.')
  }
}

export async function listPickupWindows(shop, client = prisma) {
  await releaseExpiredPickupReservations(client, { shopId: shop.id })
  const windows = await client.pickupWindow.findMany({
    where: { shopId: shop.id },
    orderBy: [{ isActive: 'desc' }, { position: 'asc' }, { label: 'asc' }],
  })
  const weeklyCapacity = windows
    .filter((window) => window.isActive)
    .reduce((sum, window) => sum + window.capacity, 0)
  const weeklyDeliveryCapacity = windows
    .filter((window) => window.isActive && window.deliveryEnabled)
    .reduce((sum, window) => sum + window.deliveryCapacity, 0)

  return {
    windows: windows.map((window) => serializePickupWindow(window)),
    summary: {
      windows: windows.length,
      active: windows.filter((window) => window.isActive).length,
      weeklyCapacity,
      weeklyDeliveryCapacity,
      dailyCapacity: shop.pickupDailyCapacity ?? null,
      deliveryDailyCapacity: shop.deliveryDailyCapacity ?? null,
      pickupHoldMinutes: pickupHoldMinutes(shop),
      preparationLeadDays: shop.preparationLeadDays,
      maxAdvanceDays: shop.maxAdvanceDays,
      workingDays: normalizeWorkingDays(shop.workingDays),
    },
  }
}

export async function createPickupWindow(shop, body) {
  return prisma.$transaction(async (tx) => {
    const data = windowPayload(body)
    await assertLabelFree(shop.id, data.label, null, tx)
    if (!data.position) {
      const max = await tx.pickupWindow.aggregate({
        where: { shopId: shop.id },
        _max: { position: true },
      })
      data.position = (max._max.position ?? 0) + 1
    }
    const window = await tx.pickupWindow.create({ data: { ...data, shopId: shop.id } })
    return serializePickupWindow(window)
  })
}

export async function updatePickupWindow(shop, windowId, body) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.pickupWindow.findFirst({
      where: { id: windowId, shopId: shop.id },
    })
    if (!existing) throw ApiError.notFound('PICKUP_WINDOW_NOT_FOUND', 'That pickup window does not exist.')
    const data = windowPayload(body, existing)
    if (data.label !== existing.label) {
      await assertLabelFree(shop.id, data.label, windowId, tx)
    }
    const window = await tx.pickupWindow.update({ where: { id: windowId }, data })
    return serializePickupWindow(window)
  })
}

export async function deletePickupWindow(shop, windowId) {
  const window = await prisma.pickupWindow.findFirst({
    where: { id: windowId, shopId: shop.id },
    include: {
      _count: { select: { reservations: true, orders: true, overrides: true } },
    },
  })
  if (!window) throw ApiError.notFound('PICKUP_WINDOW_NOT_FOUND', 'That pickup window does not exist.')
  if (window._count.reservations > 0 || window._count.orders > 0) {
    throw ApiError.conflict(
      'WINDOW_IN_USE',
      'This window already has bookings. Disable it instead of deleting it, so pickup history stays intact.',
    )
  }
  await prisma.pickupWindow.delete({ where: { id: window.id } })
  return { id: window.id, label: window.label, overrides: window._count.overrides }
}

function overrideInput(slot) {
  const capacity = slot.capacity == null || slot.capacity === '' ? null : Number(slot.capacity)
  if (capacity != null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 200)) {
    throw ApiError.badRequest(
      'INVALID_CAPACITY',
      'A date-specific capacity must be between 1 and 200.',
    )
  }
  return { capacity, isActive: slot.isActive !== false }
}

/**
 * One date's book: every recurring window with its override, plus the counts
 * already reserved and the day-level ceiling.
 */
export async function getPickupDate(shop, dateISO, client = prisma) {
  const date = isoToDate(dateISO)
  if (!date) throw ApiError.badRequest('INVALID_DATE', 'Choose a valid date.')

  await releaseExpiredPickupReservations(client, { shopId: shop.id })
  const [windows, overrides, holiday, reservations] = await Promise.all([
    client.pickupWindow.findMany({
      where: { shopId: shop.id },
      orderBy: [{ isActive: 'desc' }, { position: 'asc' }, { label: 'asc' }],
    }),
    loadPickupOverrides(shop.id, [dateISO], client),
    client.shopHoliday.findUnique({ where: { shopId_date: { shopId: shop.id, date } } }),
    client.pickupReservation.findMany({
      where: {
        shopId: shop.id,
        pickupDate: date,
        status: { in: ['RESERVED', 'CONFIRMED'] },
      },
      select: { windowId: true },
    }),
  ])

  const reservedByWindow = new Map()
  for (const reservation of reservations) {
    reservedByWindow.set(
      reservation.windowId,
      (reservedByWindow.get(reservation.windowId) ?? 0) + 1,
    )
  }
  const workingDays = normalizeWorkingDays(shop.workingDays)
  const dailyCapacity = Number(shop.pickupDailyCapacity)

  return {
    date: dateISO,
    isWorkingDay: workingDays.includes(weekdayISO(dateISO)),
    isHoliday: Boolean(holiday),
    holiday: holiday ? serializeHoliday(holiday) : null,
    isPast: dateISO < todayISO(shop.timezone),
    dayCapacity: Number.isFinite(dailyCapacity) && dailyCapacity > 0 ? dailyCapacity : null,
    dayReserved: reservations.length,
    windows: windows.map((window) => {
      const override = overrides.get(`${dateISO}:${window.id}`) ?? null
      const reserved = reservedByWindow.get(window.id) ?? 0
      const capacity = effectiveCapacity(window, override)
      return {
        ...serializePickupWindow(window, override),
        reserved,
        left: Math.max(0, capacity - reserved),
        overrideCapacity: override?.capacity ?? null,
        overrideIsActive: override?.isActive ?? null,
      }
    }),
  }
}

export async function savePickupDate(shop, dateISO, slots) {
  const date = isoToDate(dateISO)
  if (!date) throw ApiError.badRequest('INVALID_DATE', 'Choose a valid date.')

  await prisma.$transaction(async (tx) => {
    const windows = await tx.pickupWindow.findMany({
      where: { shopId: shop.id },
      select: { id: true },
    })
    const known = new Set(windows.map((window) => window.id))
    for (const slot of slots) {
      if (!known.has(slot.windowId)) {
        throw ApiError.badRequest('PICKUP_WINDOW_NOT_FOUND', 'One of those windows no longer exists.')
      }
      const values = overrideInput(slot)
      const key = { shopId_date_windowId: { shopId: shop.id, date, windowId: slot.windowId } }
      const reset = values.capacity == null && values.isActive
      if (reset) {
        await tx.pickupSlotOverride.deleteMany({
          where: { shopId: shop.id, date, windowId: slot.windowId },
        })
        continue
      }
      await tx.pickupSlotOverride.upsert({
        where: key,
        create: { shopId: shop.id, date, windowId: slot.windowId, ...values },
        update: values,
      })
    }
  })

  return getPickupDate(shop, dateISO)
}

export async function updatePickupPolicy(shop, body) {
  const hold = Number(body.pickupHoldMinutes ?? pickupHoldMinutes(shop))
  if (!Number.isInteger(hold) || hold < MIN_HOLD_MINUTES || hold > MAX_HOLD_MINUTES) {
    throw ApiError.badRequest(
      'INVALID_HOLD_MINUTES',
      `An unpaid-order hold must be between ${MIN_HOLD_MINUTES} and ${MAX_HOLD_MINUTES} minutes.`,
    )
  }

  const rawDaily = body.pickupDailyCapacity
  const dailyCapacity =
    rawDaily == null || rawDaily === '' || Number(rawDaily) === 0 ? null : Number(rawDaily)
  if (
    dailyCapacity != null &&
    (!Number.isInteger(dailyCapacity) || dailyCapacity < 1 || dailyCapacity > 500)
  ) {
    throw ApiError.badRequest(
      'INVALID_DAILY_CAPACITY',
      'The daily pickup capacity must be between 1 and 500, or blank for no cap.',
    )
  }

  const updated = await prisma.shop.update({
    where: { id: shop.id },
    data: {
      pickupHoldMinutes: hold,
      pickupDailyCapacity: dailyCapacity,
      ...(body.deliveryDailyCapacity !== undefined
        ? { deliveryDailyCapacity: parseDeliveryDailyCapacity(body.deliveryDailyCapacity) }
        : {}),
    },
    select: {
      pickupHoldMinutes: true,
      pickupDailyCapacity: true,
      deliveryDailyCapacity: true,
    },
  })
  return updated
}

export async function listBlockedDates(shop, { from } = {}) {
  const holidays = await loadHolidays(shop.id, { from: from || todayISO(shop.timezone) })
  return holidays.map(serializeHoliday)
}

export async function addBlockedDate(shop, { date, label }) {
  const parsed = isoToDate(date)
  if (!parsed) throw ApiError.badRequest('INVALID_DATE', 'Choose a valid date.')
  try {
    const holiday = await prisma.shopHoliday.upsert({
      where: { shopId_date: { shopId: shop.id, date: parsed } },
      update: { label: label || null },
      create: { shopId: shop.id, date: parsed, label: label || null },
    })
    return serializeHoliday(holiday)
  } catch (error) {
    if (error?.code === 'P2002') {
      throw ApiError.conflict('DATE_ALREADY_BLOCKED', 'That date is already blocked.')
    }
    throw error
  }
}

export async function removeBlockedDate(shop, holidayId) {
  const holiday = await prisma.shopHoliday.findFirst({
    where: { id: holidayId, shopId: shop.id },
  })
  if (!holiday) throw ApiError.notFound('DATE_NOT_BLOCKED', 'That blocked date does not exist.')
  await prisma.shopHoliday.delete({ where: { id: holiday.id } })
  return serializeHoliday(holiday)
}

export async function pickupCalendar(shop, query, client = prisma) {
  const view = ['day', 'week', 'month'].includes(query.view) ? query.view : 'week'
  return getPickupCalendar(shop, { view, date: query.date }, client)
}

export { DEFAULT_HOLD_MINUTES, MAX_HOLD_MINUTES, MIN_HOLD_MINUTES, pickupTimeLabel }
