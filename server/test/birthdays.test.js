import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BIRTHDAY_WINDOW_DAYS,
  birthdayOccurrenceISO,
  daysBetweenISO,
  isWithinBirthdayWindow,
  nextBirthdayISO,
} from '../src/lib/dates.js'
import {
  birthdayCouponCode,
  canSendBirthdayGreeting,
  renderBirthdayMessage,
} from '../src/modules/birthdays/rules.js'

function utcDate(iso) {
  return new Date(`${iso}T00:00:00.000Z`)
}

test('resolves a birthday in the requested year, including 29 February', () => {
  assert.equal(birthdayOccurrenceISO(utcDate('1993-08-18'), 2026), '2026-08-18')
  assert.equal(birthdayOccurrenceISO(utcDate('1992-02-29'), 2026), '2026-02-28')
  assert.equal(birthdayOccurrenceISO(utcDate('1992-02-29'), 2028), '2028-02-29')
})

test('finds the next birthday across the year boundary', () => {
  assert.equal(nextBirthdayISO(utcDate('1993-11-11'), '2026-11-11'), '2026-11-11')
  assert.equal(nextBirthdayISO(utcDate('1993-11-15'), '2026-11-11'), '2026-11-15')
  assert.equal(nextBirthdayISO(utcDate('1993-03-02'), '2026-11-11'), '2027-03-02')
  assert.equal(nextBirthdayISO(utcDate('1993-01-02'), '2026-12-30'), '2027-01-02')
})

test('counts whole days between ISO dates', () => {
  assert.equal(daysBetweenISO('2026-11-11', '2026-11-18'), 7)
  assert.equal(daysBetweenISO('2026-11-11', '2026-11-11'), 0)
  assert.equal(daysBetweenISO('2026-12-30', '2027-01-02'), 3)
})

test('allows birthday coupons inside the window only', () => {
  const birthday = utcDate('1993-11-15')

  assert.equal(BIRTHDAY_WINDOW_DAYS, 7)
  assert.ok(isWithinBirthdayWindow(birthday, '2026-11-15'))
  assert.ok(isWithinBirthdayWindow(birthday, '2026-11-08'))
  assert.ok(isWithinBirthdayWindow(birthday, '2026-11-22'))
  assert.equal(isWithinBirthdayWindow(birthday, '2026-11-07'), false)
  assert.equal(isWithinBirthdayWindow(birthday, '2026-11-23'), false)

  assert.ok(isWithinBirthdayWindow(utcDate('1993-01-02'), '2026-12-30'))
  assert.ok(isWithinBirthdayWindow(utcDate('1993-01-02'), '2027-01-05'))
})

test('birthday messages require explicit birthday consent', () => {
  assert.equal(canSendBirthdayGreeting({ birthdayConsent: true }), true)
  assert.equal(canSendBirthdayGreeting({ birthdayConsent: false }), false)
  assert.equal(
    canSendBirthdayGreeting({ birthdayConsent: true, deletionRequestedAt: new Date() }),
    false,
  )
  assert.equal(canSendBirthdayGreeting(null), false)
})

test('builds a readable per-customer birthday code', () => {
  assert.equal(birthdayCouponCode('Asha Rao', '1115', '7k2m'), 'BDAY-AR1115-7K2M')
  assert.equal(birthdayCouponCode('Meera', '0102', 'A1'), 'BDAY-ME0102-A1XX')
  assert.equal(birthdayCouponCode('', '1115', 'ZZZZ'), 'BDAY-BD1115-ZZZZ')
})

test('renders every birthday message token', () => {
  const message = renderBirthdayMessage(
    'Happy birthday, {name}! {shop} has {offer}. Use {coupon} by {validUntil}.',
    {
      name: 'Asha Rao',
      shopName: 'The Cake Atelier',
      code: 'BDAY-AR1115-7K2M',
      offer: '15% off',
      validUntil: '22 Nov 2026',
    },
  )

  assert.equal(
    message,
    'Happy birthday, Asha! The Cake Atelier has 15% off. Use BDAY-AR1115-7K2M by 22 Nov 2026.',
  )
  assert.match(
    renderBirthdayMessage('Hi {name}', { name: '' }),
    /^Hi there$/,
  )
})
