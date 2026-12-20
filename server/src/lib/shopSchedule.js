import { prisma } from '../db/prisma.js'
import { ApiError } from './apiError.js'
import { dateToISO, isoToDate, weekdayISO } from './dates.js'

export const DAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Home bakeries rest on Monday by default; any day can be configured. */
export const DEFAULT_WORKING_DAYS = [0, 2, 3, 4, 5, 6]

export function normalizeWorkingDays(value) {
  if (!Array.isArray(value)) return [...DEFAULT_WORKING_DAYS]
  const unique = [...new Set(value.map((day) => Number(day)))]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b)
  return unique.length > 0 ? unique : [...DEFAULT_WORKING_DAYS]
}

export function formatMinute(minute) {
  const safe = Math.max(0, Math.min(24 * 60, Number(minute) || 0))
  const hours = Math.floor(safe / 60)
  const minutes = safe % 60
  const suffix = hours >= 12 ? 'pm' : 'am'
  const displayHour = hours % 12 === 0 ? 12 : hours % 12
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${suffix}`
}

export function workingDaysLabel(workingDays = DEFAULT_WORKING_DAYS) {
  const days = normalizeWorkingDays(workingDays)
  if (days.length === 7) return 'Every day'
  if (days.length === 0) return 'Closed'
  return days.map((day) => DAY_SHORT[day]).join(', ')
}

export function isWorkingDay(shop, dateISO, holidayDates = new Set()) {
  if (!dateISO) return false
  if (holidayDates.has(dateISO)) return false
  return normalizeWorkingDays(shop?.workingDays).includes(weekdayISO(dateISO))
}

export function assertShopOpen(shop, dateISO, holidayDates, { code, label }) {
  if (holidayDates.has(dateISO)) {
    throw ApiError.badRequest(
      code,
      `${label} is unavailable on ${dateISO}: the studio is closed for a holiday.`,
    )
  }
  if (!normalizeWorkingDays(shop?.workingDays).includes(weekdayISO(dateISO))) {
    throw ApiError.badRequest(
      code,
      `${label} is unavailable on ${dateISO}: the studio is closed that day.`,
    )
  }
}

export function shopAcceptsFulfilment(shop, fulfilment) {
  const mode = shop?.checkoutMode ?? 'PICKUP_ONLY'
  if (fulfilment === 'PICKUP') return mode !== 'DELIVERY_ONLY'
  if (fulfilment === 'DELIVERY') return mode !== 'PICKUP_ONLY'
  return false
}

export function serializeHoliday(holiday) {
  return {
    id: holiday.id,
    date: dateToISO(holiday.date),
    label: holiday.label ?? null,
  }
}

export async function loadHolidays(shopId, { from, to, client = prisma } = {}) {
  return client.shopHoliday.findMany({
    where: {
      shopId,
      ...(from || to
        ? {
            date: {
              ...(from ? { gte: isoToDate(from) } : {}),
              ...(to ? { lte: isoToDate(to) } : {}),
            },
          }
        : {}),
    },
    orderBy: { date: 'asc' },
  })
}

export async function holidayDateSet(shopId, from, to, client = prisma) {
  const holidays = await loadHolidays(shopId, { from, to, client })
  return new Set(holidays.map((holiday) => dateToISO(holiday.date)))
}
