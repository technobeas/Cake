import { brand } from '../data/brand'

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

/** Split the free-form studio address into readable lines for the storefront. */
export function shopAddressLines(shop) {
  const raw =
    shop?.location?.address ||
    [brand.address.line1, brand.address.line2, `${brand.address.city} ${brand.address.pincode}`].join(
      ', ',
    )
  if (/\r?\n/.test(raw)) {
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  }
  const parts = raw
    .split(',')
    .map((line) => line.trim())
    .filter(Boolean)
  if (parts.length <= 2) return parts
  return [parts.slice(0, -2).join(', '), ...parts.slice(-2)]
}

export function shopMapsUrl(shop) {
  return shop?.location?.mapsUrl || brand.mapsUrl
}

export function shopPhone(shop) {
  return shop?.contact?.phone || brand.phone
}

export function phoneHref(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return null
  return `tel:${digits.length === 10 ? `91${digits}` : digits}`
}

export function shopEmail(shop) {
  return shop?.contact?.email || brand.email
}

/**
 * Public opening hours from the shop schedule. The API already resolves the
 * labels, so the storefront does not need to duplicate the scheduling logic.
 */
export function shopHours(shop) {
  const hours = shop?.hours
  if (!hours?.openingLabel || !hours?.closingLabel) return brand.hours

  const rows = [
    {
      days: shortWorkingDays(hours.workingDays) || hours.workingDaysLabel || 'Open',
      time: `${hours.openingLabel} – ${hours.closingLabel}`,
    },
  ]
  const closed = DAY_NAMES.map((name, day) => ({ name, day })).filter(
    ({ day }) => !(hours.workingDays ?? []).includes(day),
  )
  for (const { name } of closed) rows.push({ days: name, time: 'Closed' })
  return rows
}

/** Compress working-day numbers into labels such as “Tue – Sun” or “Mon & Wed”. */
function shortWorkingDays(workingDays) {
  if (!Array.isArray(workingDays) || workingDays.length === 0) return ''
  const short = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const week = [1, 2, 3, 4, 5, 6, 0]
  const open = new Set(workingDays)
  if (week.every((day) => open.has(day))) return 'Every day'

  const runs = []
  let current = []
  for (const day of week) {
    if (open.has(day)) current.push(day)
    else if (current.length) {
      runs.push(current)
      current = []
    }
  }
  if (current.length) runs.push(current)

  return runs
    .map((run) =>
      run.length >= 3
        ? `${short[run[0]]} – ${short[run[run.length - 1]]}`
        : run.map((day) => short[day]).join(' & '),
    )
    .join(', ')
}

export function shopPickupNote(shop) {
  return shop?.location?.pickupInstructions || brand.pickupNote
}
