import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateAdvance,
  calculateCart,
  couponDiscount,
  priceLine,
} from '../src/modules/checkout/pricing.js'

const shop = {
  advancePercent: 30,
  minAdvancePaise: 30000,
  allowFullPayment: true,
}

function makeProduct(overrides = {}) {
  return {
    id: 'product-1',
    name: 'Chocolate Truffle',
    slug: 'chocolate-truffle',
    status: 'ACTIVE',
    basePricePaise: 70000,
    images: [{ url: 'https://example.test/cake.jpg' }],
    options: [
      {
        id: 'size',
        name: 'Size',
        slug: 'size',
        type: 'SINGLE',
        isRequired: true,
        minSelections: 1,
        maxSelections: 1,
        values: [
          { id: 'half', label: '0.5 kg', slug: '0.5kg', priceDeltaPaise: 0, isDefault: true, isAvailable: true },
          { id: 'one', label: '1 kg', slug: '1kg', priceDeltaPaise: 20000, isDefault: false, isAvailable: true },
        ],
      },
      {
        id: 'egg',
        name: 'Egg preference',
        slug: 'egg',
        type: 'SINGLE',
        isRequired: true,
        minSelections: 1,
        maxSelections: 1,
        values: [
          { id: 'with-egg', label: 'With egg', slug: 'with-egg', priceDeltaPaise: 0, isDefault: true, isAvailable: true },
          { id: 'eggless', label: 'Eggless', slug: 'eggless', priceDeltaPaise: 8000, isDefault: false, isAvailable: true },
          { id: 'sold-out', label: 'Sold out', slug: 'sold-out', priceDeltaPaise: 1000, isDefault: false, isAvailable: false },
        ],
      },
      {
        id: 'addons',
        name: 'Little extras',
        slug: 'add-ons',
        type: 'MULTI',
        isRequired: false,
        minSelections: 0,
        maxSelections: 2,
        values: [
          { id: 'candles', label: 'Candles', slug: 'candles', priceDeltaPaise: 4000, isDefault: false, isAvailable: true },
          { id: 'chocolate', label: 'Extra chocolate', slug: 'extra-chocolate', priceDeltaPaise: 10000, isDefault: false, isAvailable: true },
        ],
      },
    ],
    ...overrides,
  }
}

test('prices a line from server-side option deltas', () => {
  const line = priceLine(makeProduct(), {
    quantity: 2,
    selections: {
      size: ['one'],
      egg: ['eggless'],
      'add-ons': ['candles', 'chocolate'],
    },
    message: 'Happy birthday',
  })

  assert.equal(line.unitPricePaise, 70000 + 20000 + 8000 + 4000 + 10000)
  assert.equal(line.totalPaise, 112000 * 2)
  assert.equal(line.message, 'Happy birthday')
  assert.equal(line.optionsSnapshot.length, 3)
})

test('uses a default value for a required single-select option', () => {
  const line = priceLine(makeProduct(), { quantity: 1, selections: {} })
  assert.equal(line.unitPricePaise, 70000)
  assert.equal(line.optionsSnapshot[0].values[0].slug, '0.5kg')
})

test('rejects a required option with no selection or default', () => {
  const product = makeProduct()
  product.options[0].values = product.options[0].values.map((value) => ({
    ...value,
    isDefault: false,
  }))

  assert.throws(
    () => priceLine(product, { quantity: 1, selections: {} }),
    (error) => error.code === 'OPTION_REQUIRED',
  )
})

test('rejects an unavailable option value', () => {
  assert.throws(
    () => priceLine(makeProduct(), { quantity: 1, selections: { egg: ['sold-out'] } }),
    (error) => error.code === 'OPTION_VALUE_UNAVAILABLE',
  )
})

test('rejects selecting more than one value for a single-select option', () => {
  assert.throws(
    () => priceLine(makeProduct(), { quantity: 1, selections: { size: ['half', 'one'] } }),
    (error) => error.code === 'OPTION_SINGLE',
  )
})

test('caps a percentage coupon and enforces its minimum order', () => {
  const coupon = {
    id: 'coupon-1',
    code: 'BIRTHDAY15',
    label: 'Birthday treat',
    type: 'PERCENT',
    value: 15,
    minOrderPaise: 50000,
    maxDiscountPaise: 20000,
    usageLimit: 100,
    usedCount: 0,
    isActive: true,
    startsAt: null,
    endsAt: null,
  }

  assert.equal(couponDiscount(78000, coupon).amountPaise, 11700)
  assert.equal(couponDiscount(200000, coupon).amountPaise, 20000)

  assert.throws(
    () => couponDiscount(40000, coupon),
    (error) => error.code === 'COUPON_MIN_ORDER',
  )
})

test('rejects expired and exhausted coupons', () => {
  const base = {
    id: 'coupon-2',
    code: 'SWEET10',
    label: 'Sweet',
    type: 'PERCENT',
    value: 10,
    minOrderPaise: 0,
    maxDiscountPaise: null,
    usageLimit: 5,
    usedCount: 0,
    isActive: true,
    startsAt: null,
    endsAt: null,
  }

  assert.throws(
    () => couponDiscount(10000, { ...base, endsAt: new Date(Date.now() - 1000) }),
    (error) => error.code === 'COUPON_EXPIRED',
  )
  assert.throws(
    () => couponDiscount(10000, { ...base, usedCount: 5 }),
    (error) => error.code === 'COUPON_EXHAUSTED',
  )
})

test('calculates the configured advance with the minimum applied', () => {
  assert.equal(calculateAdvance(shop, 70200), 30000)
  assert.equal(calculateAdvance(shop, 200000), 60000)
  assert.equal(calculateAdvance({ advancePercent: 30, minAdvancePaise: 30000 }, 50000), 30000)
  assert.equal(calculateAdvance({ advancePercent: 30, minAdvancePaise: 30000 }, 20000), 20000)
})

test('builds cart totals with a coupon applied to the server price', () => {
  const coupon = {
    id: 'coupon-3',
    code: 'ATELIER200',
    label: 'Atelier welcome',
    type: 'FIXED',
    value: 20000,
    minOrderPaise: 0,
    maxDiscountPaise: null,
    usageLimit: 100,
    usedCount: 0,
    isActive: true,
    startsAt: null,
    endsAt: null,
  }

  const result = calculateCart({
    shop,
    products: [makeProduct()],
    items: [{ productId: 'product-1', quantity: 1, selections: { egg: ['eggless'] } }],
    coupon,
  })

  assert.equal(result.totals.subtotalPaise, 78000)
  assert.equal(result.totals.discountPaise, 20000)
  assert.equal(result.totals.totalPaise, 58000)
  assert.equal(result.totals.advancePaise, 30000)
  assert.equal(result.coupon.code, 'ATELIER200')
})
