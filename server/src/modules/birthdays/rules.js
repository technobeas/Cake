import { BIRTHDAY_WINDOW_DAYS } from '../../lib/dates.js'

export const BIRTHDAY_CHANNELS = ['WHATSAPP', 'EMAIL', 'PHONE', 'IN_PERSON']

export const DEFAULT_BIRTHDAY_MESSAGE =
  'Happy birthday, {name}! A little treat from {shop}: {offer}. Use code {coupon} by {validUntil}.'

export const BIRTHDAY_MESSAGE_TOKENS = [
  { token: '{name}', description: 'Customer first name' },
  { token: '{shop}', description: 'Bakery name' },
  { token: '{offer}', description: 'Offer summary' },
  { token: '{coupon}', description: 'Generated coupon code' },
  { token: '{validUntil}', description: 'Last day the code works' },
]

export { BIRTHDAY_WINDOW_DAYS }

/**
 * Birthday messages are a separate consent from general marketing, so the
 * BIRTHDAY flag is the delivery gate. Deletion-locked accounts are never
 * contacted, whatever their old flags say.
 */
export function canSendBirthdayGreeting(profile) {
  return Boolean(profile?.birthdayConsent) && !profile?.deletionRequestedAt
}

export function hasBirthday(profile) {
  return Boolean(profile?.birthday)
}

export function birthdayInitials(name = '') {
  const letters = String(name)
    .normalize('NFKD')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (letters.length === 0) return 'BD'
  if (letters.length === 1) return letters[0].slice(0, 2).toUpperCase()
  return `${letters[0][0]}${letters[letters.length - 1][0]}`.toUpperCase()
}

/**
 * A readable, per-customer code such as `BDAY-AS1115-7K2M`. The random suffix
 * is supplied by the caller so this stays deterministic in tests.
 */
export function birthdayCouponCode(name, monthDay, random) {
  const suffix = String(random ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(4, 'X')
  return `BDAY-${birthdayInitials(name)}${monthDay}-${suffix}`
}

export function renderBirthdayMessage(
  template,
  { name, shopName, code, offer, validUntil },
) {
  const source = String(template || DEFAULT_BIRTHDAY_MESSAGE)
  const values = {
    '{name}': String(name || '').trim().split(/\s+/)[0] || 'there',
    '{shop}': shopName || 'the bakery',
    '{coupon}': code || '',
    '{offer}': offer || 'a birthday treat',
    '{validUntil}': validUntil || '',
  }

  return Object.entries(values).reduce(
    (message, [token, value]) => message.split(token).join(value),
    source,
  )
}
