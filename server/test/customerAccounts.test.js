import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_LOYALTY,
  earnedPointsForOrder,
  loyaltyConfig,
  makeReferralCode,
  quoteRedemption,
} from '../src/modules/customers/loyalty.js'
import {
  POLICY_VERSION,
  listConsentState,
  serializeAddress,
  serializeCustomer,
} from '../src/modules/customers/service.js'
import { applyLoyaltyDiscount } from '../src/modules/checkout/pricing.js'

const shop = { id: 'shop-1', settings: {}, timezone: 'Asia/Kolkata' }

function fakeTx(balance) {
  return {
    loyaltyAccount: {
      findUnique: async () => (balance === null ? null : { balance, shopId: shop.id }),
    },
  }
}

test('loyalty settings fall back to the documented defaults', () => {
  assert.deepEqual(loyaltyConfig(shop), DEFAULT_LOYALTY)
  assert.equal(loyaltyConfig({ settings: { loyalty: { enabled: false } } }).enabled, false)
  assert.equal(
    loyaltyConfig({ settings: { loyalty: { signupPoints: 50, minRedeemPoints: 250 } } })
      .signupPoints,
    50,
  )
  assert.equal(
    loyaltyConfig({ settings: { loyalty: { maxRedeemPointsPerOrder: -5 } } })
      .maxRedeemPointsPerOrder,
    DEFAULT_LOYALTY.maxRedeemPointsPerOrder,
  )
})

test('earns one point per full ₹100 after loyalty discount', () => {
  const config = loyaltyConfig(shop)
  assert.equal(earnedPointsForOrder({ totalPaise: 9999 }, config), 0)
  assert.equal(earnedPointsForOrder({ totalPaise: 10000 }, config), 1)
  assert.equal(earnedPointsForOrder({ totalPaise: 25999 }, config), 2)
  assert.equal(earnedPointsForOrder({ totalPaise: 10000, loyaltyDiscountPaise: 5000 }, config), 0)
  assert.equal(
    earnedPointsForOrder(
      { totalPaise: 30000, loyaltyDiscountPaise: 10000 },
      { ...config, pointsPerHundredRupees: 2 },
    ),
    4,
  )
})

test('rejects redemption without a signed-in customer', async () => {
  await assert.rejects(
    quoteRedemption(fakeTx(500), {
      shop,
      customer: null,
      points: 200,
      merchandisePaise: 200000,
    }),
    (error) => error.code === 'CUSTOMER_SIGNIN_REQUIRED',
  )
})

test('enforces minimum, maximum and available point limits', async () => {
  const customer = { id: 'customer-1' }

  await assert.rejects(
    quoteRedemption(fakeTx(500), { shop, customer, points: 50, merchandisePaise: 200000 }),
    (error) => error.code === 'LOYALTY_MIN_POINTS',
  )
  await assert.rejects(
    quoteRedemption(fakeTx(5000), { shop, customer, points: 1200, merchandisePaise: 200000 }),
    (error) => error.code === 'LOYALTY_MAX_POINTS',
  )
  await assert.rejects(
    quoteRedemption(fakeTx(120), { shop, customer, points: 200, merchandisePaise: 200000 }),
    (error) => error.code === 'LOYALTY_POINTS_INSUFFICIENT',
  )
  await assert.rejects(
    quoteRedemption(fakeTx(500), { shop, customer, points: 100, merchandisePaise: 20000 }),
    (error) => error.code === 'LOYALTY_MIN_ORDER',
  )
})

test('caps redemption at the merchandise value and reports the balance', async () => {
  const quote = await quoteRedemption(fakeTx(500), {
    shop,
    customer: { id: 'customer-1' },
    points: 500,
    merchandisePaise: 35000,
  })

  assert.equal(quote.availablePoints, 500)
  assert.equal(quote.points, 500)
  assert.equal(quote.discountPaise, 25000)
  assert.equal(quote.config.redemptionPointValuePaise, 50)
  assert.equal(quote.config.minRedeemPoints, 100)
})

test('applies loyalty discount without touching the delivery fee', () => {
  const totals = {
    subtotalPaise: 120000,
    discountPaise: 20000,
    deliveryFeePaise: 5000,
    totalPaise: 105000,
    advancePaise: 31500,
    balancePaise: 105000,
  }

  const discounted = applyLoyaltyDiscount(totals, { advancePercent: 30, minAdvancePaise: 30000 }, 15000)
  assert.equal(discounted.loyaltyDiscountPaise, 15000)
  assert.equal(discounted.totalPaise, 90000)
  assert.equal(discounted.deliveryFeePaise, 5000)
  assert.equal(discounted.advancePaise, 30000)

  const capped = applyLoyaltyDiscount(totals, { advancePercent: 30, minAdvancePaise: 30000 }, 900000)
  assert.equal(capped.loyaltyDiscountPaise, 100000)
  assert.equal(capped.totalPaise, 5000)
})

test('resolves the latest consent per type and marks required consents', async () => {
  const tx = {
    customerConsent: {
      findMany: async () => [
        { type: 'TERMS', granted: true, createdAt: new Date('2026-11-01') },
        { type: 'MARKETING', granted: true, createdAt: new Date('2026-11-01') },
        { type: 'MARKETING', granted: false, createdAt: new Date('2026-11-09') },
      ],
    },
  }

  const state = await listConsentState(tx, shop.id, 'customer-1')
  const byType = Object.fromEntries(state.map((entry) => [entry.type, entry]))

  assert.equal(byType.TERMS.granted, true)
  assert.equal(byType.TERMS.required, true)
  assert.equal(byType.MARKETING.granted, false)
  assert.equal(byType.MARKETING.required, false)
  assert.equal(byType.PUSH.granted, false)
  assert.equal(byType.PUSH.policyVersion, POLICY_VERSION)
})

test('creates readable referral codes and serializes profiles', () => {
  const code = makeReferralCode('Meera Kapoor')
  assert.match(code, /^MEERA[A-Z2-9]{4}$/)
  assert.notEqual(makeReferralCode('Meera Kapoor'), makeReferralCode('Meera Kapoor'))

  const customer = serializeCustomer({
    id: 'customer-1',
    name: 'Meera Kapoor',
    phone: '9876500011',
    email: 'meera@example.com',
    birthday: new Date('1994-08-18T00:00:00.000Z'),
    referralCode: 'MEERA4K2P',
    deletionRequestedAt: null,
    createdAt: new Date('2026-11-11T08:00:00.000Z'),
  })

  assert.equal(customer.birthday, '1994-08-18')
  assert.equal(customer.referralCode, 'MEERA4K2P')

  const address = serializeAddress({
    id: 'address-1',
    label: 'Home',
    recipient: 'Meera Kapoor',
    phone: '9876500011',
    line1: 'Flat 4, Rose Court',
    line2: null,
    area: 'Koregaon Park',
    landmark: null,
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
    instructions: null,
    isDefault: true,
  })
  assert.equal(address.isDefault, true)
  assert.equal(address.pincode, '411001')
})
