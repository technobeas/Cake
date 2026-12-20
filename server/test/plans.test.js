import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import {
  defaultFeatures,
  FEATURE_KEYS,
  LIMIT_KEYS,
  pickFeatures,
  pickLimits,
  resolveFeatures,
  resolveLimits,
  unknownFeatureKeys,
  zeroLimits,
} from '../src/lib/entitlementCatalog.js'
import { startOfMonthInZone } from '../src/lib/dates.js'

// The database URL must be set before Prisma-backed modules are imported, so
// entitlements (which owns the Prisma client) loads after this block.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'plan-tests-access-secret-000000001'
  process.env.JWT_REFRESH_SECRET ||= 'plan-tests-refresh-secret-0000001'
}

const {
  assertFeature,
  assertLimit,
  hasFeature,
  subscriptionState,
  SUBSCRIPTION_GRACE_DAYS,
} = await import('../src/lib/entitlements.js')

test('plan features resolve against the catalogue', () => {
  assert.deepEqual(defaultFeatures(), Object.fromEntries(FEATURE_KEYS.map((key) => [key, false])))
  assert.equal(FEATURE_KEYS.includes('inventory'), true)
  assert.equal(FEATURE_KEYS.includes('loyalty'), true)
  assert.equal(FEATURE_KEYS.includes('custom_domain'), true)

  const resolved = resolveFeatures({ coupons: true, unknown_feature: true })
  assert.equal(resolved.coupons, true)
  assert.equal(resolved.inventory, false)
  assert.equal('unknown_feature' in resolved, false)
  assert.deepEqual(unknownFeatureKeys({ coupons: true, nope: false }), ['nope'])

  // Partial picks only touch supplied keys, so a PATCH never turns other
  // features off by omission.
  assert.deepEqual(pickFeatures({ inventory: true }), { inventory: true })
})

test('plan limits clamp, default and keep unlimited negative one', () => {
  const limits = resolveLimits({ products: 50, staff: -1, monthly_orders: 2.9 })
  assert.equal(limits.products, 50)
  assert.equal(limits.staff, -1)
  assert.equal(limits.monthly_orders, 2)
  assert.equal(limits.storage_mb, 250)
  assert.deepEqual(Object.keys(limits).sort(), [...LIMIT_KEYS].sort())

  assert.deepEqual(pickLimits({ products: 12 }), { products: 12 })
  assert.deepEqual(pickLimits({ products: 'abc' }), {})
})

test('subscription state expires after the grace window', () => {
  const end = new Date('2026-11-10T00:00:00.000Z')
  const base = { status: 'ACTIVE', currentPeriodEnd: end }

  const active = subscriptionState(base, new Date('2026-11-05T00:00:00.000Z'))
  assert.equal(active.state, 'ACTIVE')
  assert.equal(active.enabled, true)

  const grace = subscriptionState(base, new Date('2026-11-12T00:00:00.000Z'))
  assert.equal(grace.state, 'GRACE')
  assert.equal(grace.enabled, true)
  assert.equal(grace.daysRemaining, -2)

  const expiredAt = new Date(end.getTime() + SUBSCRIPTION_GRACE_DAYS * 86_400_000 + 1000)
  const expired = subscriptionState(base, expiredAt)
  assert.equal(expired.state, 'EXPIRED')
  assert.equal(expired.enabled, false)

  assert.equal(subscriptionState({ ...base, status: 'TRIALING' }, new Date('2026-11-05')).state, 'TRIAL')
  assert.equal(subscriptionState(null).state, 'NONE')
  assert.equal(subscriptionState(null).enabled, false)
})

test('the usage month starts at local midnight', () => {
  const ist = startOfMonthInZone('Asia/Kolkata', new Date('2026-11-12T20:00:00.000Z'))
  assert.equal(ist.toISOString(), '2026-10-31T18:30:00.000Z')

  const utc = startOfMonthInZone('UTC', new Date('2026-11-12T20:00:00.000Z'))
  assert.equal(utc.toISOString(), '2026-11-01T00:00:00.000Z')
})

test('feature and limit enforcement throw actionable error codes', () => {
  const active = {
    enabled: true,
    state: 'ACTIVE',
    plan: { code: 'growth', name: 'Growth' },
    features: { ...defaultFeatures(), coupons: true, loyalty: false },
    limits: { ...resolveLimits({ products: 2, staff: -1, monthly_orders: 5 }) },
  }

  assert.equal(hasFeature(active, 'coupons'), true)
  assert.equal(hasFeature(active, 'loyalty'), false)
  assert.doesNotThrow(() => assertFeature(active, 'coupons'))

  assert.throws(
    () => assertFeature(active, 'loyalty'),
    (error) => error.statusCode === 403 && error.code === 'PLAN_FEATURE_REQUIRED',
  )

  assert.doesNotThrow(() => assertLimit(active, 'products', 1))
  assert.doesNotThrow(() => assertLimit(active, 'staff', 1_000_000))
  assert.throws(
    () => assertLimit(active, 'products', 2),
    (error) =>
      error.statusCode === 403 &&
      error.code === 'PLAN_LIMIT_REACHED' &&
      error.details.limit === 2 &&
      error.details.used === 2,
  )

  const expired = { ...active, enabled: false, features: defaultFeatures(), limits: zeroLimits() }
  assert.throws(
    () => assertFeature(expired, 'coupons'),
    (error) => error.code === 'PLAN_FEATURE_REQUIRED',
  )
  assert.throws(
    () => assertLimit(expired, 'products', 0),
    (error) => error.code === 'PLAN_LIMIT_REACHED',
  )
})

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run plan API checks.'

test('plan CRUD and entitlement enforcement at the API layer', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }, checkout] = await Promise.all([
    import('supertest'),
    import('../src/app.js'),
    import('../src/db/prisma.js'),
    import('../src/modules/checkout/service.js'),
  ])

  const unique = randomUUID().slice(0, 8)
  const planCode = `qa-${unique}`
  let planId = null
  let shopId = null
  const createdUserIds = []

  async function login(email, password) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password })
    assert.equal(response.status, 200, `${email} should sign in: ${response.text}`)
    return response.body.data.accessToken
  }

  const platformToken = await login('admin@cakeatelier.test', 'Platform@12345')
  const auth = (token) => ({ Authorization: `Bearer ${token}` })

  try {
    await t.test('creates, lists and validates a data-driven plan', async () => {
      const created = await request(app)
        .post('/api/v1/platform/plans')
        .set(auth(platformToken))
        .send({
          code: planCode,
          name: `QA ${unique}`,
          description: 'Temporary plan used by the test suite.',
          priceMonthlyPaise: 149900,
          priceAnnualPaise: 1_499000,
          features: { online_orders: true, coupons: true, inventory: false, loyalty: true },
          limits: { products: 12, staff: 2, monthly_orders: 4, storage_mb: 20 },
        })
      assert.equal(created.status, 201, created.text)
      const plan = created.body.data.plan
      planId = plan.id
      assert.equal(plan.code, planCode)
      assert.equal(plan.features.coupons, true)
      assert.equal(plan.features.inventory, false)
      assert.equal(plan.features.custom_domain, false)
      assert.equal(plan.limits.monthly_orders, 4)
      assert.equal(plan.priceAnnualPaise, 1_499000)

      // A monthly-only plan must keep a null annual price, not ₹0.
      const monthlyOnly = await request(app)
        .post('/api/v1/platform/plans')
        .set(auth(platformToken))
        .send({
          code: `${planCode}-monthly`,
          name: `QA Monthly ${unique}`,
          priceMonthlyPaise: 50000,
          priceAnnualPaise: null,
        })
      assert.equal(monthlyOnly.status, 201, monthlyOnly.text)
      assert.equal(monthlyOnly.body.data.plan.priceAnnualPaise, null)
      const reloaded = await request(app)
        .get(`/api/v1/platform/plans/${monthlyOnly.body.data.plan.id}`)
        .set(auth(platformToken))
      assert.equal(reloaded.body.data.plan.priceAnnualPaise, null)
      await prisma.plan.delete({ where: { id: monthlyOnly.body.data.plan.id } })

      const list = await request(app)
        .get('/api/v1/platform/plans')
        .set(auth(platformToken))
      assert.equal(list.status, 200)
      assert.ok(list.body.data.plans.some((item) => item.code === planCode))
      assert.ok(list.body.data.catalog.features.some((feature) => feature.key === 'coupons'))
      assert.ok(list.body.data.catalog.limits.some((limit) => limit.key === 'storage_mb'))

      const duplicate = await request(app)
        .post('/api/v1/platform/plans')
        .set(auth(platformToken))
        .send({ code: planCode, name: 'Duplicate', priceMonthlyPaise: 100 })
      assert.equal(duplicate.status, 409)
      assert.equal(duplicate.body.error.code, 'PLAN_CODE_IN_USE')

      const unknown = await request(app)
        .post('/api/v1/platform/plans')
        .set(auth(platformToken))
        .send({
          code: `${planCode}-x`,
          name: 'Unknown feature',
          priceMonthlyPaise: 100,
          features: { telepathy: true },
        })
      assert.equal(unknown.status, 400)
      assert.equal(unknown.body.error.code, 'UNKNOWN_PLAN_FEATURE')
    })

    await t.test('patches plan features without clearing untouched keys', async () => {
      const updated = await request(app)
        .patch(`/api/v1/platform/plans/${planId}`)
        .set(auth(platformToken))
        .send({ features: { inventory: true }, limits: { products: 15 } })
      assert.equal(updated.status, 200, updated.text)
      assert.equal(updated.body.data.plan.features.inventory, true)
      assert.equal(updated.body.data.plan.features.coupons, true)
      assert.equal(updated.body.data.plan.features.loyalty, true)
      assert.equal(updated.body.data.plan.limits.products, 15)
      assert.equal(updated.body.data.plan.limits.monthly_orders, 4)
    })

    await t.test('enforces plan features on bakery APIs', async () => {
      const shop = await request(app)
        .post('/api/v1/platform/shops')
        .set(auth(platformToken))
        .send({
          name: `Plan Gate ${unique}`,
          ownerName: 'Plan Owner',
          ownerEmail: `plan-owner-${unique}@example.com`,
          ownerPassword: 'PlanOwner@12345',
          planCode: 'starter',
          status: 'TRIAL',
        })
      assert.equal(shop.status, 201, shop.text)
      shopId = shop.body.data.shop.id
      const owner = await prisma.user.findUnique({
        where: { email: `plan-owner-${unique}@example.com` },
        select: { id: true },
      })
      createdUserIds.push(owner.id)
      const ownerToken = await login(`plan-owner-${unique}@example.com`, 'PlanOwner@12345')

      const blockedInventory = await request(app)
        .get('/api/v1/admin/inventory')
        .set(auth(ownerToken))
        .set('X-Shop-Slug', shop.body.data.shop.slug)
      assert.equal(blockedInventory.status, 403)
      assert.equal(blockedInventory.body.error.code, 'PLAN_FEATURE_REQUIRED')

      const blockedCoupons = await request(app)
        .get('/api/v1/admin/coupons')
        .set(auth(ownerToken))
        .set('X-Shop-Slug', shop.body.data.shop.slug)
      assert.equal(blockedCoupons.status, 403)
      assert.equal(blockedCoupons.body.error.code, 'PLAN_FEATURE_REQUIRED')

      const ordersStillWork = await request(app)
        .get('/api/v1/admin/orders')
        .set(auth(ownerToken))
        .set('X-Shop-Slug', shop.body.data.shop.slug)
      assert.equal(ordersStillWork.status, 200)

      const assigned = await request(app)
        .patch(`/api/v1/platform/shops/${shopId}/plan`)
        .set(auth(platformToken))
        .send({ planCode })
      assert.equal(assigned.status, 200, assigned.text)
      assert.equal(assigned.body.data.entitlements.plan.code, planCode)
      assert.equal(assigned.body.data.entitlements.features.coupons, true)
      assert.equal(assigned.body.data.entitlements.features.inventory, true)

      const couponsNow = await request(app)
        .get('/api/v1/admin/coupons')
        .set(auth(ownerToken))
        .set('X-Shop-Slug', shop.body.data.shop.slug)
      assert.equal(couponsNow.status, 200)

      const audit = await prisma.auditLog.findFirst({
        where: { shopId, action: 'shop.plan_changed' },
        orderBy: { createdAt: 'desc' },
      })
      assert.ok(audit)
      assert.equal(audit.metadata.to, planCode)
      assert.equal(audit.metadata.from, 'starter')
    })

    await t.test('blocks ordering once the monthly limit is reached', async () => {
      const plan = await prisma.plan.findUnique({ where: { id: planId } })
      await request(app)
        .patch(`/api/v1/platform/plans/${planId}`)
        .set(auth(platformToken))
        .send({ limits: { ...plan.limits, monthly_orders: 0 } })

      const shop = await prisma.shop.findUnique({ where: { id: shopId } })
      await assert.rejects(
        () =>
          checkout.placeOrder(shop, {
            items: [],
            fulfilment: 'PICKUP',
            pickup: { date: '2027-01-01', windowId: 'none' },
            customer: { name: 'Limit Test', phone: '9876500000' },
            paymentChoice: 'ADVANCE',
            redeemPoints: 0,
          }),
        (error) =>
          error.statusCode === 403 &&
          error.code === 'PLAN_LIMIT_REACHED' &&
          error.details.limit === 0,
      )
    })

    await t.test('archives plans and refuses to assign them', async () => {
      const archived = await request(app)
        .patch(`/api/v1/platform/plans/${planId}`)
        .set(auth(platformToken))
        .send({ isActive: false })
      assert.equal(archived.status, 200, archived.text)
      assert.equal(archived.body.data.plan.isActive, false)

      const assign = await request(app)
        .patch(`/api/v1/platform/shops/${shopId}/plan`)
        .set(auth(platformToken))
        .send({ planCode })
      assert.equal(assign.status, 400)
      assert.equal(assign.body.error.code, 'PLAN_ARCHIVED')
    })
  } finally {
    if (shopId) await prisma.shop.deleteMany({ where: { id: shopId } })
    if (createdUserIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    }
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } }).catch(() => {})
    await prisma.$disconnect()
  }
})
