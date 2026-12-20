import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  assertCouponCustomerEligible,
  couponStatus,
  eligibleSubtotalPaise,
} from '../src/modules/coupons/rules.js'
import { couponDiscount } from '../src/modules/checkout/pricing.js'

const shop = { timezone: 'Asia/Kolkata' }

function coupon(overrides = {}) {
  return {
    id: 'coupon-1',
    code: 'SWEET10',
    label: 'A little sweetness',
    description: null,
    type: 'PERCENT',
    value: 10,
    minOrderPaise: 0,
    maxDiscountPaise: 15000,
    usageLimit: null,
    perCustomerLimit: null,
    usedCount: 0,
    isActive: true,
    startsAt: null,
    endsAt: null,
    firstOrderOnly: false,
    newCustomerOnly: false,
    birthdayOnly: false,
    eligibleProductIds: [],
    eligibleCategoryIds: [],
    ...overrides,
  }
}

test('derives coupon status from time, usage and pause state', () => {
  const now = new Date('2026-11-11T10:00:00.000Z')
  assert.equal(couponStatus(coupon(), now), 'ACTIVE')
  assert.equal(couponStatus(coupon({ isActive: false }), now), 'INACTIVE')
  assert.equal(
    couponStatus(coupon({ startsAt: new Date('2026-12-01T00:00:00.000Z') }), now),
    'SCHEDULED',
  )
  assert.equal(
    couponStatus(coupon({ endsAt: new Date('2026-11-01T00:00:00.000Z') }), now),
    'EXPIRED',
  )
  assert.equal(couponStatus(coupon({ usageLimit: 5, usedCount: 5 }), now), 'EXHAUSTED')
})

test('only eligible cakes count towards the discount', () => {
  const products = [
    { id: 'p1', categoryId: 'c1' },
    { id: 'p2', categoryId: 'c2' },
  ]
  const lines = [
    { productId: 'p1', totalPaise: 50000 },
    { productId: 'p2', totalPaise: 70000 },
  ]

  assert.equal(eligibleSubtotalPaise(lines, products, coupon()), 120000)
  assert.equal(
    eligibleSubtotalPaise(lines, products, coupon({ eligibleProductIds: ['p1'] })),
    50000,
  )
  assert.equal(
    eligibleSubtotalPaise(lines, products, coupon({ eligibleCategoryIds: ['c2'] })),
    70000,
  )
})

test('applies a percentage offer to the eligible portion only', () => {
  const result = couponDiscount(120000, coupon(), { eligibleSubtotalPaise: 50000 })
  assert.equal(result.amountPaise, 5000)
  assert.equal(result.coupon.eligibleSubtotalPaise, 50000)

  assert.throws(
    () => couponDiscount(120000, coupon(), { eligibleSubtotalPaise: 0 }),
    /does not apply/,
  )
})

test('birthday offers need a matching saved birthday', () => {
  const now = new Date('2026-11-11T06:00:00.000Z')
  const birthdayCoupon = coupon({ birthdayOnly: true })

  assert.doesNotThrow(() =>
    assertCouponCustomerEligible(birthdayCoupon, {
      customer: { birthday: new Date('1992-11-11T00:00:00.000Z'), createdAt: now },
      shop,
      now,
    }),
  )
  assert.throws(
    () =>
      assertCouponCustomerEligible(birthdayCoupon, {
        customer: { birthday: new Date('1992-05-02T00:00:00.000Z'), createdAt: now },
        shop,
        now,
      }),
    /within 7 days of your birthday/,
  )
  assert.throws(
    () => assertCouponCustomerEligible(birthdayCoupon, { customer: null, shop, now }),
    /signed-in account/,
  )
})

test('reusable birthday offers cannot be redeemed directly', () => {
  assert.throws(
    () =>
      couponDiscount(100000, coupon({ birthdayOnly: true, birthdayTemplate: true }), {
        now: new Date('2026-11-11T06:00:00.000Z'),
      }),
    /personal code/,
  )
})

test('first-order and new-customer rules reject repeat customers', () => {
  const now = new Date('2026-11-11T06:00:00.000Z')
  const recent = { createdAt: new Date('2026-11-01T00:00:00.000Z'), birthday: null }
  const old = { createdAt: new Date('2026-01-01T00:00:00.000Z'), birthday: null }

  assert.doesNotThrow(() =>
    assertCouponCustomerEligible(coupon({ firstOrderOnly: true }), {
      customer: recent,
      orderCount: 0,
      shop,
      now,
    }),
  )
  assert.throws(
    () =>
      assertCouponCustomerEligible(coupon({ firstOrderOnly: true }), {
        customer: recent,
        orderCount: 1,
        shop,
        now,
      }),
    /first order/,
  )

  assert.doesNotThrow(() =>
    assertCouponCustomerEligible(coupon({ newCustomerOnly: true }), {
      customer: recent,
      shop,
      now,
    }),
  )
  assert.throws(
    () =>
      assertCouponCustomerEligible(coupon({ newCustomerOnly: true }), {
        customer: old,
        shop,
        now,
      }),
    /last 30 days/,
  )
})

test('per-customer limits stop the next redemption', () => {
  const now = new Date('2026-11-11T06:00:00.000Z')
  const limited = coupon({ perCustomerLimit: 2 })
  const customer = { createdAt: now, birthday: null }

  assert.doesNotThrow(() =>
    assertCouponCustomerEligible(limited, { customer, redemptionCount: 1, shop, now }),
  )
  assert.throws(
    () =>
      assertCouponCustomerEligible(limited, { customer, redemptionCount: 2, shop, now }),
    /can be used 2 times per customer/,
  )
})
