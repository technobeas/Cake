import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

/**
 * Staff access is enforced by middleware, Prisma and the token store together,
 * so these checks need a migrated, seeded database:
 *
 *   TEST_DATABASE_URL=…/atelier_test npm test
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'staff-access-secret-000000000001'
  process.env.JWT_REFRESH_SECRET ||= 'staff-refresh-secret-00000000001'
}

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run staff API checks.'

test('bakery staff roles, permissions and sessions', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }] = await Promise.all([
    import('supertest'),
    import('../src/app.js'),
    import('../src/db/prisma.js'),
  ])

  const shop = await prisma.shop.findUnique({ where: { slug: 'the-cake-atelier' } })
  assert.ok(shop, 'seed the demo bakery before running these checks')

  async function login(email, password, options = {}) {
    return request(app).post('/api/v1/auth/login').send({ email, password, ...options })
  }

  const owner = await login('owner@thecakeatelier.test', 'Atelier@12345')
  assert.equal(owner.status, 200, owner.text)
  const ownerToken = owner.body.data.accessToken

  const manager = await login('manager@thecakeatelier.test', 'Manager@12345')
  assert.equal(manager.status, 200, manager.text)
  const managerToken = manager.body.data.accessToken

  const admin = (token) => ({
    Authorization: `Bearer ${token}`,
    'X-Shop-Slug': shop.slug,
  })

  const unique = randomUUID().slice(0, 8)
  const email = `staff-${unique}@thecakeatelier.test`
  const password = 'Vanilla-Studio-24'
  let membershipId = null
  let userId = null

  try {
    await t.test('lists the team with the role and permission catalogue', async () => {
      const response = await request(app).get('/api/v1/admin/staff').set(admin(managerToken))
      assert.equal(response.status, 200, response.text)

      const { members, catalog, actor } = response.body.data
      assert.ok(members.some((member) => member.role === 'OWNER'))
      assert.ok(members.some((member) => member.role === 'MANAGER'))
      assert.ok(catalog.roles.some((role) => role.role === 'BAKER'))
      assert.ok(catalog.groups.some((group) => group.key === 'orders'))
      assert.equal(actor.role, 'MANAGER')
      assert.equal(actor.canManage, false)
    })

    await t.test('blocks a manager from creating or editing staff', async () => {
      const create = await request(app).post('/api/v1/admin/staff').set(admin(managerToken)).send({
        name: 'Intruder',
        email: `intruder-${unique}@thecakeatelier.test`,
        password: 'NotAllowed-123',
        role: 'ORDER_MANAGER',
      })
      assert.equal(create.status, 403)
    })

    await t.test('owner creates a scoped order manager', async () => {
      const response = await request(app)
        .post('/api/v1/admin/staff')
        .set(admin(ownerToken))
        .send({
          name: 'Test Order Manager',
          email,
          phone: `9${unique.replace(/\D/g, '').padEnd(9, '0').slice(0, 9)}`,
          password,
          role: 'ORDER_MANAGER',
          permissions: ['kitchen.view'],
        })

      assert.equal(response.status, 201, response.text)
      const member = response.body.data.member
      assert.equal(member.email, email)
      assert.equal(member.role, 'ORDER_MANAGER')
      assert.ok(member.effectivePermissions.includes('orders.view'))
      assert.ok(member.effectivePermissions.includes('kitchen.view'))
      assert.ok(member.effectivePermissions.includes('settings.manage') === false)

      membershipId = member.id
      userId = member.userId
    })

    await t.test('the new account can only open permitted sections', async () => {
      const session = await login(email, password)
      assert.equal(session.status, 200, session.text)
      assert.equal(session.body.data.user.memberships[0].role, 'ORDER_MANAGER')
      assert.ok(session.body.data.user.memberships[0].effectivePermissions.includes('kitchen.view'))

      const token = session.body.data.accessToken
      const orders = await request(app).get('/api/v1/admin/orders').set(admin(token))
      assert.equal(orders.status, 200, orders.text)

      const kitchen = await request(app).get('/api/v1/admin/kitchen').set(admin(token))
      assert.equal(kitchen.status, 200, kitchen.text)

      const coupons = await request(app).get('/api/v1/admin/coupons').set(admin(token))
      assert.equal(coupons.status, 403)

      const team = await request(app).get('/api/v1/admin/staff').set(admin(token))
      assert.equal(team.status, 403)
    })

    await t.test('rejects unknown permissions and foreign membership ids', async () => {
      const unknown = await request(app)
        .patch(`/api/v1/admin/staff/${membershipId}`)
        .set(admin(ownerToken))
        .send({ permissions: ['orders.view', 'orders.destroy'] })
      assert.equal(unknown.status, 400)
      assert.equal(unknown.body.error.code, 'UNKNOWN_PERMISSION')

      const foreign = await request(app)
        .patch('/api/v1/admin/staff/does-not-exist')
        .set(admin(ownerToken))
        .send({ name: 'Nobody' })
      assert.equal(foreign.status, 404)
    })

    await t.test('an individual grant unlocks only its own route', async () => {
      const session = await login(email, password)
      const token = session.body.data.accessToken

      const denied = await request(app)
        .patch('/api/v1/admin/shop')
        .set(admin(token))
        .send({ allowFullPayment: true })
      assert.equal(denied.status, 403)

      const granted = await request(app)
        .patch(`/api/v1/admin/staff/${membershipId}`)
        .set(admin(ownerToken))
        .send({ permissions: ['kitchen.view', 'shop.manage'] })
      assert.equal(granted.status, 200, granted.text)
      assert.deepEqual(granted.body.data.member.permissions, ['kitchen.view', 'settings.manage'])

      const allowed = await request(app)
        .patch('/api/v1/admin/shop')
        .set(admin(token))
        .send({ allowFullPayment: true })
      assert.equal(allowed.status, 200, allowed.text)
    })

    await t.test('deactivation revokes sessions and blocks sign-in', async () => {
      const session = await login(email, password)
      const token = session.body.data.accessToken

      const response = await request(app)
        .patch(`/api/v1/admin/staff/${membershipId}`)
        .set(admin(ownerToken))
        .send({ isActive: false })
      assert.equal(response.status, 200, response.text)
      assert.equal(response.body.data.member.isActive, false)

      const blocked = await request(app).get('/api/v1/admin/orders').set(admin(token))
      assert.ok([401, 403].includes(blocked.status), `got ${blocked.status}: ${blocked.text}`)

      const signIn = await login(email, password)
      assert.equal(signIn.status, 403)

      const activeTokens = await prisma.refreshToken.count({
        where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      })
      assert.equal(activeTokens, 0)
    })

    await t.test('reactivation restores access', async () => {
      const response = await request(app)
        .patch(`/api/v1/admin/staff/${membershipId}`)
        .set(admin(ownerToken))
        .send({ isActive: true })
      assert.equal(response.status, 200, response.text)

      const signIn = await login(email, password)
      assert.equal(signIn.status, 200, signIn.text)
    })

    await t.test('remember-me issues a long session and it can be revoked', async () => {
      const agent = request.agent(app)
      const response = await agent
        .post('/api/v1/auth/login')
        .send({ email, password, rememberMe: true })
      assert.equal(response.status, 200, response.text)
      assert.equal(response.body.data.session.rememberMe, true)

      const cookie = response.headers['set-cookie']?.find((value) =>
        value.startsWith('atelier_refresh='),
      )
      assert.ok(cookie, 'login should set the refresh cookie')
      assert.match(cookie, /Max-Age=2592000/i)

      const token = response.body.data.accessToken
      const sessions = await agent
        .get('/api/v1/auth/sessions')
        .set({ Authorization: `Bearer ${token}`, 'X-Shop-Slug': shop.slug })
      assert.equal(sessions.status, 200, sessions.text)
      const currentSessions = sessions.body.data.sessions.filter((session) => session.current)
      assert.equal(currentSessions.length, 1)
      assert.equal(currentSessions[0].rememberMe, true)
      assert.equal(sessions.body.data.policy.rememberMeDays, 30)

      const revoke = await agent
        .post('/api/v1/auth/sessions/revoke-others')
        .set('Authorization', `Bearer ${token}`)
      assert.equal(revoke.status, 200, revoke.text)

      const again = await agent
        .post('/api/v1/auth/sessions/revoke-others')
        .set('Authorization', `Bearer ${token}`)
      assert.equal(again.body.data.revoked, 0)
    })

    await t.test('a standard session uses the working-day window', async () => {
      const response = await login(email, password)
      assert.equal(response.status, 200, response.text)
      assert.equal(response.body.data.session.rememberMe, false)

      const stored = await prisma.refreshToken.findFirst({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: 'desc' },
      })
      const hours = (stored.expiresAt.getTime() - Date.now()) / (60 * 60 * 1000)
      assert.ok(hours > 11 && hours <= 12.1, `expected a 12 hour window, got ${hours}`)
    })

    await t.test('owner sends a reset link, which changes the password and ends sessions', async () => {
      const link = await request(app)
        .post(`/api/v1/admin/staff/${membershipId}/password-reset`)
        .set(admin(ownerToken))
      assert.equal(link.status, 200, link.text)
      assert.ok(link.body.data.resetToken, 'development returns the reset token')

      const nextPassword = 'Chocolate-Studio-25'
      const reset = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: link.body.data.resetToken, password: nextPassword })
      assert.equal(reset.status, 200, reset.text)

      const oldPassword = await login(email, password)
      assert.equal(oldPassword.status, 401)

      const newPassword = await login(email, nextPassword)
      assert.equal(newPassword.status, 200, newPassword.text)

      const reused = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: link.body.data.resetToken, password: 'Another-Password-26' })
      assert.equal(reused.status, 400)
    })

    await t.test('an owner cannot pause their own account', async () => {
      const ownerMember = await prisma.shopUser.findFirst({
        where: { shopId: shop.id, userId: (await prisma.user.findUnique({
          where: { email: 'owner@thecakeatelier.test' },
        })).id },
      })

      const response = await request(app)
        .patch(`/api/v1/admin/staff/${ownerMember.id}`)
        .set(admin(ownerToken))
        .send({ isActive: false })
      assert.equal(response.status, 400)
      assert.equal(response.body.error.code, 'SELF_DEACTIVATION')
    })
  } finally {
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } })
    }
  }
})
