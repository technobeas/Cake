const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export const BIRTHDAY_WINDOW_DAYS = 7

export function dateToISO(date) {
  if (!date) return null
  return new Date(date).toISOString().slice(0, 10)
}

export function isoToDate(iso) {
  if (!ISO_DATE_PATTERN.test(String(iso ?? ''))) return null
  return new Date(`${iso}T00:00:00.000Z`)
}

export function addDaysISO(iso, days) {
  const date = isoToDate(iso)
  if (!date) return null
  date.setUTCDate(date.getUTCDate() + days)
  return dateToISO(date)
}

export function weekdayISO(iso) {
  const date = isoToDate(iso)
  return date ? date.getUTCDay() : null
}

export function todayISO(timeZone = 'Asia/Kolkata', now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function isPastDate(iso, timeZone = 'Asia/Kolkata') {
  return iso < todayISO(timeZone)
}

function zoneOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const asUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second),
  )
  return asUtc - Math.floor(date.getTime() / 1000) * 1000
}

/**
 * The first instant of the shop's calendar month, so usage limits reset at
 * local midnight rather than at UTC midnight.
 */
export function startOfMonthInZone(timeZone = 'Asia/Kolkata', now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const localMidnight = Date.UTC(Number(values.year), Number(values.month) - 1, 1)

  const firstOffset = zoneOffsetMs(new Date(localMidnight), timeZone)
  const candidate = new Date(localMidnight - firstOffset)
  const correctedOffset = zoneOffsetMs(candidate, timeZone)
  return correctedOffset === firstOffset
    ? candidate
    : new Date(localMidnight - correctedOffset)
}

/**
 * The birthday's calendar day in a given year, clamped for 29 February in a
 * non-leap year so a saved birthday still resolves every year.
 */
export function birthdayOccurrenceISO(birthday, year) {
  const iso = dateToISO(birthday)
  if (!iso) return null
  const [, month, day] = iso.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}

export function nextBirthdayISO(birthday, today) {
  if (!birthday || !ISO_DATE_PATTERN.test(String(today ?? ''))) return null
  const year = Number(String(today).slice(0, 4))
  for (let offset = 0; offset <= 2; offset += 1) {
    const occurrence = birthdayOccurrenceISO(birthday, year + offset)
    if (occurrence >= today) return occurrence
  }
  return null
}

export function daysBetweenISO(from, to) {
  const start = isoToDate(from)
  const end = isoToDate(to)
  if (!start || !end) return null
  return Math.round((end.getTime() - start.getTime()) / 86_400_000)
}

/**
 * True while today sits inside the birthday window, looking at last year, this
 * year and next year so January birthdays work from late December.
 */
export function isWithinBirthdayWindow(
  birthday,
  today,
  windowDays = BIRTHDAY_WINDOW_DAYS,
) {
  if (!birthday || !ISO_DATE_PATTERN.test(String(today ?? ''))) return false
  const year = Number(String(today).slice(0, 4))
  for (let offset = -1; offset <= 1; offset += 1) {
    const occurrence = birthdayOccurrenceISO(birthday, year + offset)
    const distance = daysBetweenISO(today, occurrence)
    if (distance != null && Math.abs(distance) <= windowDays) return true
  }
  return false
}
