import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

/**
 * These checks need a real database because tenant isolation is enforced by
 * Prisma queries and middleware together. They run only when TEST_DATABASE_URL
 * points at a migrated, seeded database:
 *
 *   createdb atelier_test
 *   DATABASE_URL=…/atelier_test npx prisma migrate deploy
 *   DATABASE_URL=…/atelier_test npm run db:seed
 *   TEST_DATABASE_URL=…/atelier_test npm test
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'tenant-isolation-access-secret-0001'
  process.env.JWT_REFRESH_SECRET ||= 'tenant-isolation-refresh-secret-01'
}

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run API isolation checks.'

test('tenant isolation and platform access at the API layer', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }, platform] = await Promise.all([
    import('supertest'),
    import('../src/app.js'),
    import('../src/db/prisma.js'),
    import('../src/modules/platform/service.js'),
  ])

  async function login(email, password) {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password })
    assert.equal(response.status, 200, `${email} should sign in: ${response.text}`)
    return response.body.data.accessToken
  }

  const shops = await prisma.shop.findMany({
    where: { slug: { in: ['the-cake-atelier', 'sweet-layers'] } },
    select: { id: true, slug: true, name: true },
  })
  assert.equal(shops.length, 2, 'seed the demo bakeries before running these checks')
  const atelier = shops.find((shop) => shop.slug === 'the-cake-atelier')
  const sweet = shops.find((shop) => shop.slug === 'sweet-layers')

  const atelierToken = await login('owner@thecakeatelier.test', 'Atelier@12345')
  const sweetToken = await login('owner@sweetlayers.test', 'Sweet@12345')

  await t.test('rejects cross-tenant admin reads', async () => {
    const foreign = await request(app)
      .get('/api/v1/admin/orders')
      .set('Authorization', `Bearer ${atelierToken}`)
      .set('X-Shop-Slug', sweet.slug)
    assert.equal(foreign.status, 403)
    assert.match(foreign.body.error.message, /not a member/i)

    const own = await request(app)
      .get('/api/v1/admin/orders')
      .set('Authorization', `Bearer ${atelierToken}`)
      .set('X-Shop-Slug', atelier.slug)
    assert.equal(own.status, 200)

    const anonymous = await request(app)
      .get('/api/v1/admin/orders')
      .set('X-Shop-Slug', atelier.slug)
    assert.equal(anonymous.status, 401)
  })

  await t.test('rejects a forged shop header without membership', async () => {
    const response = await request(app)
      .get('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${sweetToken}`)
      .set('X-Shop-Slug', atelier.slug)
    assert.equal(response.status, 403)
  })

  await t.test('keeps storefront catalogues separate', async () => {
    const [atelierProducts, sweetProducts] = await Promise.all([
      request(app).get('/api/v1/storefront/products?limit=50').set('X-Shop-Slug', atelier.slug),
      request(app).get('/api/v1/storefront/products?limit=50').set('X-Shop-Slug', sweet.slug),
    ])
    assert.equal(atelierProducts.status, 200)
    assert.equal(sweetProducts.status, 200)

    const atelierIds = atelierProducts.body.data.products.map((product) => product.id)
    const sweetIds = sweetProducts.body.data.products.map((product) => product.id)
    assert.ok(atelierIds.length > 0 && sweetIds.length > 0)
    assert.equal(atelierIds.filter((id) => sweetIds.includes(id)).length, 0)

    const rows = await prisma.product.findMany({
      where: { id: { in: [...atelierIds, ...sweetIds] } },
      select: { id: true, shopId: true },
    })
    const shopByProduct = new Map(rows.map((row) => [row.id, row.shopId]))
    assert.ok(atelierIds.every((id) => shopByProduct.get(id) === atelier.id))
    assert.ok(sweetIds.every((id) => shopByProduct.get(id) === sweet.id))
  })

  await t.test('blocks bakery owners from platform routes', async () => {
    const response = await request(app)
      .get('/api/v1/platform/shops')
      .set('Authorization', `Bearer ${atelierToken}`)
    assert.equal(response.status, 403)
  })

  const platformToken = await login('admin@cakeatelier.test', 'Platform@12345')
  const supportToken = await login('support@cakeatelier.test', 'Platform@12345')
  const unique = randomUUID().slice(0, 8)
  const createdShopIds = []
  const createdUserIds = []

  try {
    await t.test('lets owners onboard a shop with a tenant id, domain and audit trail', async () => {
      const response = await request(app)
        .post('/api/v1/platform/shops')
        .set('Authorization', `Bearer ${platformToken}`)
        .send({
          name: `Isolation Bakehouse ${unique}`,
          ownerName: 'Isolation Owner',
          ownerEmail: `isolation-${unique}@example.com`,
          ownerPassword: 'Isolation@12345',
          planCode: 'growth',
          status: 'TRIAL',
        })

      assert.equal(response.status, 201, response.text)
      const shop = response.body.data.shop
      createdShopIds.push(shop.id)
      assert.ok(shop.id)
      assert.equal(shop.subdomain, shop.slug)
      assert.equal(shop.status, 'TRIAL')
      assert.equal(shop.owner.email, `isolation-${unique}@example.com`)
      assert.equal(shop.subscription.plan.code, 'growth')

      const owner = await prisma.user.findUnique({
        where: { email: shop.owner.email },
        include: { memberships: true },
      })
      createdUserIds.push(owner.id)
      assert.equal(owner.isPlatformAdmin, false)
      assert.equal(owner.memberships[0].shopId, shop.id)
      assert.equal(owner.memberships[0].role, 'OWNER')

      const audit = await prisma.auditLog.findFirst({
        where: { shopId: shop.id, action: 'shop.created' },
      })
      assert.ok(audit)
      assert.equal(audit.actorUserId, (await prisma.user.findUnique({
        where: { email: 'admin@cakeatelier.test' },
        select: { id: true },
      })).id)

      const duplicate = await request(app)
        .post('/api/v1/platform/shops')
        .set('Authorization', `Bearer ${platformToken}`)
        .send({
          name: 'Duplicate Bakehouse',
          slug: shop.slug,
          ownerName: 'Someone Else',
          ownerEmail: `duplicate-${unique}@example.com`,
          ownerPassword: 'Isolation@12345',
        })
      assert.equal(duplicate.status, 409)
      assert.equal(duplicate.body.error.code, 'SHOP_SLUG_IN_USE')
    })

    await t.test('restricts platform mutations to owner and admin roles', async () => {
      const read = await request(app)
        .get('/api/v1/platform/shops')
        .set('Authorization', `Bearer ${supportToken}`)
      assert.equal(read.status, 200)

      const write = await request(app)
        .post('/api/v1/platform/shops')
        .set('Authorization', `Bearer ${supportToken}`)
        .send({
          name: `Support Attempt ${unique}`,
          ownerName: 'Support Attempt',
          ownerEmail: `support-attempt-${unique}@example.com`,
          ownerPassword: 'Isolation@12345',
        })
      assert.equal(write.status, 403)

      const teamRead = await request(app)
        .get('/api/v1/platform/team')
        .set('Authorization', `Bearer ${platformToken}`)
      assert.equal(teamRead.status, 200)
      assert.ok(teamRead.body.data.team.some((member) => member.platformRole === 'OWNER'))

      const invite = await request(app)
        .post('/api/v1/platform/team')
        .set('Authorization', `Bearer ${platformToken}`)
        .send({
          name: 'Isolation Admin',
          email: `platform-admin-${unique}@example.com`,
          password: 'Isolation@12345',
          platformRole: 'ADMIN',
        })
      assert.equal(invite.status, 201, invite.text)
      createdUserIds.push(invite.body.data.member.id)

      const supportInvite = await request(app)
        .post('/api/v1/platform/team')
        .set('Authorization', `Bearer ${supportToken}`)
        .send({
          name: 'Nope',
          email: `nope-${unique}@example.com`,
          password: 'Isolation@12345',
        })
      assert.equal(supportInvite.status, 403)
    })

    await t.test('verifies a custom domain only with a matching TXT record', async () => {
      const shopId = createdShopIds[0]
      const domain = `isolation-${unique}.example.com`

      const blocked = await request(app)
        .patch(`/api/v1/platform/shops/${shopId}`)
        .set('Authorization', `Bearer ${platformToken}`)
        .send({ customDomain: domain })
      assert.equal(blocked.status, 400)
      assert.equal(blocked.body.error.code, 'PLAN_FEATURE_REQUIRED')

      const upgrade = await request(app)
        .patch(`/api/v1/platform/shops/${shopId}/plan`)
        .set('Authorization', `Bearer ${platformToken}`)
        .send({ planCode: 'atelier' })
      assert.equal(upgrade.status, 200, upgrade.text)
      assert.equal(upgrade.body.data.entitlements.features.custom_domain, true)

      const updated = await request(app)
        .patch(`/api/v1/platform/shops/${shopId}`)
        .set('Authorization', `Bearer ${platformToken}`)
        .send({ customDomain: domain })
      assert.equal(updated.status, 200, updated.text)
      assert.equal(updated.body.data.shop.customDomainVerified, false)

      const { verificationRecord } = await import('../src/lib/domainVerification.js')
      const expected = verificationRecord(shopId, domain)
      assert.ok(expected.host.endsWith(domain))

      await assert.rejects(
        platform.verifyPlatformDomain(shopId, { lookupTxt: async () => [] }),
        (error) => error.code === 'DOMAIN_NOT_VERIFIED',
      )

      const verified = await platform.verifyPlatformDomain(shopId, {
        lookupTxt: async (host) => (host === expected.host ? [expected.value] : []),
      })
      assert.equal(verified.shop.customDomainVerified, true)
      assert.equal(verified.alreadyVerified, false)

      const audit = await prisma.auditLog.findFirst({
        where: { shopId, action: 'shop.domain_verified' },
      })
      assert.ok(audit)

      const again = await platform.verifyPlatformDomain(shopId, {
        lookupTxt: async () => {
          throw new Error('DNS should not be queried for an already verified domain')
        },
      })
      assert.equal(again.alreadyVerified, true)
    })
  } finally {
    if (createdShopIds.length) {
      await prisma.shop.deleteMany({ where: { id: { in: createdShopIds } } })
    }
    if (createdUserIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    }
    await prisma.$disconnect()
  }
})
