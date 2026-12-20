import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_WORKING_DAYS,
  assertShopOpen,
  formatMinute,
  isWorkingDay,
  normalizeWorkingDays,
  serializeHoliday,
  shopAcceptsFulfilment,
  workingDaysLabel,
} from '../src/lib/shopSchedule.js'
import { serializePublicShop } from '../src/modules/storefront/service.js'

const shop = {
  id: 'shop-1',
  slug: 'rose-and-crumb',
  name: 'Rose & Crumb',
  description: 'Small-batch cakes from a home kitchen.',
  currency: 'INR',
  timezone: 'Asia/Kolkata',
  phone: '+91 98765 43210',
  whatsapp: '+91 98765 43211',
  email: 'hello@roseandcrumb.test',
  address: 'Flat 4, Bandra West, Mumbai',
  mapsUrl: 'https://maps.app.goo.gl/example',
  pickupLocation: 'Bandra West',
  pickupInstructions: 'Ring the bell twice.',
  socialLinks: { instagram: 'https://instagram.com/roseandcrumb' },
  logoUrl: '/uploads/shop-assets/logo.jpg',
  bannerUrl: null,
  workingDays: [0, 2, 3, 4, 5, 6],
  openingMinute: 540,
  closingMinute: 1260,
  checkoutMode: 'PICKUP_ONLY',
  minimumOrderPaise: 50000,
  advancePercent: 30,
  minAdvancePaise: 30000,
  allowFullPayment: true,
  paymentProofRequired: true,
  preparationLeadDays: 3,
  maxAdvanceDays: 21,
  customCakeRequestsEnabled: false,
  cancellationHours: 48,
  cancellationPolicy: 'Full refund up to 48 hours before pickup.',
  upiId: 'roseandcrumb@upi',
  upiName: 'Rose & Crumb',
}

test('normalises working days into a sorted, unique list', () => {
  assert.deepEqual(normalizeWorkingDays([6, 2, 2, 9, -1, '3']), [2, 3, 6])
  assert.deepEqual(normalizeWorkingDays(undefined), DEFAULT_WORKING_DAYS)
  assert.deepEqual(normalizeWorkingDays([]), DEFAULT_WORKING_DAYS)
  assert.deepEqual(normalizeWorkingDays('monday'), DEFAULT_WORKING_DAYS)
})

test('describes opening hours and rest days for humans', () => {
  assert.equal(formatMinute(540), '9:00 am')
  assert.equal(formatMinute(1260), '9:00 pm')
  assert.equal(formatMinute(0), '12:00 am')
  assert.equal(workingDaysLabel([0, 2, 3, 4, 5, 6]), 'Sun, Tue, Wed, Thu, Fri, Sat')
  assert.equal(workingDaysLabel([0, 1, 2, 3, 4, 5, 6]), 'Every day')
})

test('a home bakery rests on Monday by default', () => {
  assert.equal(isWorkingDay(shop, '2026-11-16'), false) // Monday
  assert.equal(isWorkingDay(shop, '2026-11-17'), true) // Tuesday
  assert.equal(isWorkingDay(shop, '2026-11-17', new Set(['2026-11-17'])), false)
})

test('rejects orders on rest days and holidays with a clear code', () => {
  assert.throws(
    () => assertShopOpen(shop, '2026-11-16', new Set(), { code: 'PICKUP_CLOSED', label: 'Pickup' }),
    (error) => error.statusCode === 400 && error.code === 'PICKUP_CLOSED' && /closed that day/.test(error.message),
  )
  assert.throws(
    () =>
      assertShopOpen(shop, '2026-11-17', new Set(['2026-11-17']), {
        code: 'DELIVERY_CLOSED',
        label: 'Delivery',
      }),
    (error) =>
      error.statusCode === 400 &&
      error.code === 'DELIVERY_CLOSED' &&
      /closed for a holiday/.test(error.message),
  )
  assert.doesNotThrow(() =>
    assertShopOpen(shop, '2026-11-17', new Set(), { code: 'PICKUP_CLOSED', label: 'Pickup' }),
  )
})

test('checkout mode gates pickup and delivery independently', () => {
  assert.equal(shopAcceptsFulfilment({ checkoutMode: 'PICKUP_ONLY' }, 'PICKUP'), true)
  assert.equal(shopAcceptsFulfilment({ checkoutMode: 'PICKUP_ONLY' }, 'DELIVERY'), false)
  assert.equal(shopAcceptsFulfilment({ checkoutMode: 'DELIVERY_ONLY' }, 'PICKUP'), false)
  assert.equal(shopAcceptsFulfilment({ checkoutMode: 'DELIVERY_ONLY' }, 'DELIVERY'), true)
  assert.equal(shopAcceptsFulfilment({ checkoutMode: 'BOTH' }, 'PICKUP'), true)
  assert.equal(shopAcceptsFulfilment({ checkoutMode: 'BOTH' }, 'DELIVERY'), true)
  assert.equal(shopAcceptsFulfilment({}, 'PICKUP'), true)
  assert.equal(shopAcceptsFulfilment({}, 'DELIVERY'), false)
})

test('public shop profile carries contact, location, hours and social links', () => {
  const publicShop = serializePublicShop(shop, {
    holidays: [{ id: 'holiday-1', date: new Date('2026-12-25T00:00:00.000Z'), label: 'Christmas' }],
  })

  assert.equal(publicShop.contact.whatsapp, '+91 98765 43211')
  assert.equal(publicShop.location.pickupLocation, 'Bandra West')
  assert.equal(publicShop.location.mapsUrl, 'https://maps.app.goo.gl/example')
  assert.equal(publicShop.socialLinks.instagram, 'https://instagram.com/roseandcrumb')
  assert.equal(publicShop.hours.workingDaysLabel, 'Sun, Tue, Wed, Thu, Fri, Sat')
  assert.equal(publicShop.hours.openingLabel, '9:00 am')
  assert.equal(publicShop.hours.closingLabel, '9:00 pm')
  assert.deepEqual(publicShop.holidays, [{ id: 'holiday-1', date: '2026-12-25', label: 'Christmas' }])
})

test('pickup-only shops never expose delivery at checkout', () => {
  const publicShop = serializePublicShop(shop, { deliveryEnabled: true })
  assert.equal(publicShop.checkout.checkoutMode, 'PICKUP_ONLY')
  assert.equal(publicShop.checkout.pickupEnabled, true)
  assert.equal(publicShop.checkout.deliveryEnabled, false)
  assert.equal(publicShop.checkout.minimumOrderPaise, 50000)
  assert.equal(publicShop.checkout.customCakeRequestsEnabled, false)
  assert.equal(publicShop.checkout.cancellationHours, 48)
})

test('both-mode shops expose delivery only when a zone is active', () => {
  const both = { ...shop, checkoutMode: 'BOTH' }
  assert.equal(serializePublicShop(both).checkout.deliveryEnabled, false)
  assert.equal(
    serializePublicShop(both, { deliveryEnabled: true }).checkout.deliveryEnabled,
    true,
  )
  assert.equal(
    serializePublicShop({ ...shop, checkoutMode: 'DELIVERY_ONLY' }, { deliveryEnabled: true })
      .checkout.pickupEnabled,
    false,
  )
})

test('serialises a holiday date without a timezone shift', () => {
  assert.deepEqual(
    serializeHoliday({ id: 'h1', date: new Date('2026-01-01T00:00:00.000Z'), label: null }),
    { id: 'h1', date: '2026-01-01', label: null },
  )
})
