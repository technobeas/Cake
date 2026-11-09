const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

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

export function todayISO(timeZone = 'Asia/Kolkata') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function isPastDate(iso, timeZone = 'Asia/Kolkata') {
  return iso < todayISO(timeZone)
}
