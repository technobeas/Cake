import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isProductAvailable,
  priceRangePaise,
  productAvailability,
} from '../src/lib/productAvailability.js'
import { addDaysISO, todayISO } from '../src/lib/dates.js'

/**
 * The API section needs a migrated, seeded database:
 *
 *   createdb atelier_test
 *   DATABASE_URL=…/atelier_test npx prisma migrate deploy
 *   DATABASE_URL=…/atelier_test npm run db:seed
 *   TEST_DATABASE_URL=…/atelier_test npm test
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'catalogue-access-secret-for-tests-0001'
  process.env.JWT_REFRESH_SECRET ||= 'catalogue-refresh-secret-for-tests-001'
}

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run catalogue API checks.'

function productWith(overrides = {}) {
  return {
    id: 'product-1',
    name: 'Chocolate Truffle',
    status: 'ACTIVE',
    basePricePaise: 70000,
    isAvailable: true,
    availableFrom: null,
    availableUntil: null,
    options: [
      {
        id: 'size',
        name: 'Size',
        type: 'SINGLE',
        isRequired: true,
        values: [
          { id: 'half', label: '0.5 kg', priceDeltaPaise: 0, isAvailable: true },
          { id: 'one', label: '1 kg', priceDeltaPaise: 20000, isAvailable: true },
        ],
      },
      {
        id: 'egg',
        name: 'Egg preference',
        type: 'SINGLE',
        isRequired: true,
        values: [
          { id: 'egg', label: 'With egg', priceDeltaPaise: 0, isAvailable: true },
          { id: 'eggless', label: 'Eggless', priceDeltaPaise: 8000, isAvailable: true },
        ],
      },
      {
        id: 'extras',
        name: 'Special extras',
        type: 'MULTI',
        isRequired: false,
        values: [
          { id: 'chocolate', label: 'Extra chocolate', priceDeltaPaise: 10000, isAvailable: true },
        ],
      },
    ],
    ...overrides,
  }
}

test('marks a cake sellable only when published, in stock and in season', () => {
  assert.equal(isProductAvailable(productWith(), '2026-11-13'), true)
  assert.equal(isProductAvailable(productWith({ status: 'DRAFT' }), '2026-11-13'), false)
  assert.equal(isProductAvailable(productWith({ isAvailable: false }), '2026-11-13'), false)

  const seasonal = productWith({
    availableFrom: new Date('2026-12-01T00:00:00.000Z'),
    availableUntil: new Date('2026-12-31T00:00:00.000Z'),
  })
  assert.equal(isProductAvailable(seasonal, '2026-11-30'), false)
  assert.equal(isProductAvailable(seasonal, '2026-12-01'), true)
  assert.equal(isProductAvailable(seasonal, '2026-12-31'), true)
  assert.equal(isProductAvailable(seasonal, '2027-01-01'), false)

  const availability = productAvailability(seasonal, '2026-11-30')
  assert.equal(availability.seasonal, true)
  assert.equal(availability.inSeason, false)
  assert.equal(availability.isSellable, false)
  assert.equal(availability.availableFrom, '2026-12-01')
  assert.equal(availability.availableUntil, '2026-12-31')
})

test('derives the live price range from required and multi-select variations', () => {
  assert.deepEqual(priceRangePaise(productWith()), { minPaise: 70000, maxPaise: 108000 })

  const optionalSize = productWith()
  optionalSize.options[0].isRequired = false
  assert.deepEqual(priceRangePaise(optionalSize), { minPaise: 70000, maxPaise: 108000 })
})

test('catalogue CRUD, availability and checkout validation at the API layer', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }] = await Promise.all([
    import('supertest'),
    import('../src/app.js'),
    import('../src/db/prisma.js'),
  ])

  const shop = await prisma.shop.findUnique({
    where: { slug: 'the-cake-atelier' },
    select: { id: true, slug: true, timezone: true },
  })
  assert.ok(shop, 'seed the demo bakery before running these checks')

  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'owner@thecakeatelier.test', password: 'Atelier@12345' })
  assert.equal(login.status, 200, login.text)
  const token = login.body.data.accessToken

  const headers = { Authorization: `Bearer ${token}`, 'X-Shop-Slug': shop.slug }
  const publicHeaders = { 'X-Shop-Slug': shop.slug }
  const createdProductIds = []
  const createdCategoryIds = []

  const createBody = {
    name: 'Test Opera Cake',
    description: 'Layers of coffee buttercream and dark chocolate.',
    status: 'DRAFT',
    basePricePaise: 70000,
    preparationDays: 2,
    servesMin: 6,
    servesMax: 8,
    tags: ['chocolate', 'Bestseller'],
    images: [{ url: '/uploads/products/test-opera.jpg', alt: 'Opera cake' }],
    options: [
      {
        name: 'Size',
        type: 'SINGLE',
        isRequired: true,
        values: [
          { label: '0.5 kg', priceDeltaPaise: 0, isDefault: true },
          { label: '1 kg', priceDeltaPaise: 20000 },
        ],
      },
      {
        name: 'Egg preference',
        type: 'SINGLE',
        isRequired: true,
        values: [
          { label: 'With egg', priceDeltaPaise: 0, isDefault: true },
          { label: 'Eggless', priceDeltaPaise: 8000 },
        ],
      },
      {
        name: 'Special extras',
        type: 'MULTI',
        isRequired: false,
        maxSelections: 2,
        values: [
          { label: 'Extra chocolate', priceDeltaPaise: 10000 },
          { label: 'Ferrero', priceDeltaPaise: 15000 },
        ],
      },
    ],
  }

  try {
    await t.test('creates a draft cake with variations and a live price range', async () => {
      const response = await request(app)
        .post('/api/v1/admin/catalogue/products')
        .set(headers)
        .send(createBody)
      assert.equal(response.status, 201, response.text)
      const product = response.body.data.product
      createdProductIds.push(product.id)

      assert.equal(product.status, 'DRAFT')
      assert.equal(product.slug, 'test-opera-cake')
      assert.equal(product.availability.isAvailable, true)
      assert.equal(product.availability.isSellable, false, 'a draft is not sellable')
      assert.deepEqual(product.priceRange, { minPaise: 70000, maxPaise: 123000 })
      assert.deepEqual(product.tags, ['chocolate', 'bestseller'])
      assert.equal(product.options.length, 3)
      assert.equal(product.options[0].minSelections, 1)
      assert.equal(product.options[2].maxSelections, 2)
    })

    await t.test('lists the cake with status summary and filters', async () => {
      const response = await request(app)
        .get('/api/v1/admin/catalogue/products?status=DRAFT&q=opera')
        .set(headers)
      assert.equal(response.status, 200, response.text)
      const products = response.body.data.products
      assert.equal(products.length, 1)
      assert.equal(products[0].name, 'Test Opera Cake')
      assert.ok(response.body.summary.DRAFT >= 1)
      assert.ok(response.body.summary.total >= 1)
    })

    await t.test('reconciles variations without losing kept values', async () => {
      const current = await request(app)
        .get(`/api/v1/admin/catalogue/products/${createdProductIds[0]}`)
        .set(headers)
      const product = current.body.data.product
      const size = product.options.find((option) => option.slug === 'size')
      const egg = product.options.find((option) => option.slug === 'egg-preference')

      const response = await request(app)
        .patch(`/api/v1/admin/catalogue/products/${product.id}`)
        .set(headers)
        .send({
          ...createBody,
          basePricePaise: 75000,
          options: [
            {
              id: size.id,
              name: size.name,
              type: size.type,
              values: [
                { id: size.values[0].id, label: '0.5 kg', priceDeltaPaise: 0, isDefault: true },
                { id: size.values[1].id, label: '1 kg', priceDeltaPaise: 25000 },
                { label: '1.5 kg', priceDeltaPaise: 45000 },
              ],
            },
            {
              id: egg.id,
              name: egg.name,
              type: egg.type,
              values: egg.values.map((value) => ({
                id: value.id,
                label: value.label,
                priceDeltaPaise: value.priceDeltaPaise,
                isDefault: value.isDefault,
              })),
            },
          ],
        })
      assert.equal(response.status, 200, response.text)
      const updated = response.body.data.product
      assert.equal(updated.basePricePaise, 75000)
      assert.equal(updated.options.length, 2)
      assert.equal(updated.options[0].values.length, 3)
      assert.deepEqual(updated.priceRange, { minPaise: 75000, maxPaise: 128000 })
    })

    await t.test('publishes the cake and prices a configured line on the server', async () => {
      const publish = await request(app)
        .patch(`/api/v1/admin/catalogue/products/${createdProductIds[0]}/status`)
        .set(headers)
        .send({ status: 'ACTIVE' })
      assert.equal(publish.status, 200, publish.text)
      assert.equal(publish.body.data.product.availability.isSellable, true)

      const storefront = await request(app)
        .get('/api/v1/storefront/products/test-opera-cake')
        .set(publicHeaders)
      assert.equal(storefront.status, 200, storefront.text)
      assert.equal(storefront.body.data.product.availability.isSellable, true)

      const product = storefront.body.data.product
      const size = product.options.find((option) => option.slug === 'size')
      const egg = product.options.find((option) => option.slug === 'egg-preference')

      const quote = await request(app)
        .post('/api/v1/checkout/calculate')
        .set(publicHeaders)
        .send({
          items: [
            {
              productId: product.id,
              quantity: 1,
              selections: {
                [size.id]: [size.values[1].id],
                [egg.id]: [egg.values[1].id],
              },
            },
          ],
          fulfilment: 'PICKUP',
        })
      assert.equal(quote.status, 200, quote.text)
      assert.equal(quote.body.data.items[0].unitPricePaise, 75000 + 25000 + 8000)
      assert.equal(quote.body.data.totals.subtotalPaise, 108000)
    })

    await t.test('rejects a sold-out cake at checkout', async () => {
      const soldOut = await request(app)
        .patch(`/api/v1/admin/catalogue/products/${createdProductIds[0]}`)
        .set(headers)
        .send({ ...createBody, basePricePaise: 75000, status: 'ACTIVE', isAvailable: false })
      assert.equal(soldOut.status, 200, soldOut.text)

      const product = soldOut.body.data.product
      const quote = await request(app)
        .post('/api/v1/checkout/calculate')
        .set(publicHeaders)
        .send({
          items: [{ productId: product.id, quantity: 1, selections: {} }],
          fulfilment: 'PICKUP',
        })
      assert.equal(quote.status, 400, quote.text)
      assert.equal(quote.body.error.code, 'PRODUCT_UNAVAILABLE')
    })

    await t.test('hides a seasonal cake outside its window', async () => {
      const tomorrow = addDaysISO(todayISO(shop.timezone), 1)
      const seasonal = await request(app)
        .patch(`/api/v1/admin/catalogue/products/${createdProductIds[0]}`)
        .set(headers)
        .send({
          ...createBody,
          basePricePaise: 75000,
          status: 'ACTIVE',
          isAvailable: true,
          availableFrom: tomorrow,
        })
      assert.equal(seasonal.status, 200, seasonal.text)
      assert.equal(seasonal.body.data.product.availability.seasonal, true)
      assert.equal(seasonal.body.data.product.availability.inSeason, false)

      const detail = await request(app)
        .get('/api/v1/storefront/products/test-opera-cake')
        .set(publicHeaders)
      assert.equal(detail.status, 404)

      const list = await request(app)
        .get('/api/v1/storefront/products?limit=100')
        .set(publicHeaders)
      assert.equal(list.status, 200)
      assert.equal(list.body.data.products.some((item) => item.id === createdProductIds[0]), false)
    })

    await t.test('validates the seasonal window on write', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/catalogue/products/${createdProductIds[0]}`)
        .set(headers)
        .send({
          ...createBody,
          availableFrom: '2026-12-31',
          availableUntil: '2026-12-01',
        })
      assert.equal(response.status, 400, response.text)
      assert.equal(response.body.error.code, 'INVALID_AVAILABILITY_WINDOW')
    })

    await t.test('manages categories and keeps cakes when one is deleted', async () => {
      const created = await request(app)
        .post('/api/v1/admin/catalogue/categories')
        .set(headers)
        .send({ name: 'Test Pastries', description: 'Small-batch pastries.', isActive: true })
      assert.equal(created.status, 201, created.text)
      const category = created.body.data.category
      createdCategoryIds.push(category.id)
      assert.equal(category.slug, 'test-pastries')

      const assigned = await request(app)
        .patch(`/api/v1/admin/catalogue/products/${createdProductIds[0]}`)
        .set(headers)
        .send({ ...createBody, categoryId: category.id })
      assert.equal(assigned.status, 200, assigned.text)
      assert.equal(assigned.body.data.product.category.id, category.id)

      const removed = await request(app)
        .delete(`/api/v1/admin/catalogue/categories/${category.id}`)
        .set(headers)
      assert.equal(removed.status, 204, removed.text)

      const after = await prisma.product.findUnique({ where: { id: createdProductIds[0] } })
      assert.equal(after.categoryId, null)
    })

    await t.test('enforces the product plan limit', async () => {
      const shopLimits = await prisma.shop.findUnique({ where: { id: shop.id } })
      assert.ok(shopLimits, 'shop should still exist')

      const subscription = await prisma.subscription.findFirst({
        where: { shopId: shop.id },
        orderBy: { createdAt: 'desc' },
        include: { plan: true },
      })
      const limit = Number(subscription?.plan?.limits?.products ?? -1)
      if (limit < 0) return

      const count = await prisma.product.count({ where: { shopId: shop.id } })
      for (let index = count; index < limit; index += 1) {
        const filler = await prisma.product.create({
          data: {
            shopId: shop.id,
            name: `Limit filler ${index}`,
            slug: `limit-filler-${index}-${Date.now()}`,
            status: 'DRAFT',
            basePricePaise: 10000,
          },
        })
        createdProductIds.push(filler.id)
      }

      const response = await request(app)
        .post('/api/v1/admin/catalogue/products')
        .set(headers)
        .send({ ...createBody, name: 'Over the limit cake' })
      assert.equal(response.status, 403, response.text)
      assert.equal(response.body.error.code, 'PLAN_LIMIT_REACHED')
    })
  } finally {
    if (createdProductIds.length) {
      await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } })
    }
    if (createdCategoryIds.length) {
      await prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } })
    }
  }
})
