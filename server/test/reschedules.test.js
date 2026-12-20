import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * Reschedules touch Prisma relations, capacity checks and money in one
 * transaction, so these checks need the migrated, seeded database:
 *
 *   TEST_DATABASE_URL=postgresql://…/atelier_test npm test
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'reschedule-test-access-secret-0001'
  process.env.JWT_REFRESH_SECRET ||= 'reschedule-test-refresh-secret-001'
}

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run reschedule checks.'

test('reschedules move orders between pickup and delivery', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }, dates, delivery, tokens] =
    await Promise.all([
      import('supertest'),
      import('../src/app.js'),
      import('../src/db/prisma.js'),
      import('../src/lib/dates.js'),
      import('../src/modules/delivery/service.js'),
      import('../src/lib/tokens.js'),
    ])

  const shop = await prisma.shop.findUnique({ where: { slug: 'the-cake-atelier' } })
  assert.ok(shop, 'seed the demo bakery before running these checks')
  const window = await prisma.pickupWindow.findFirst({
    where: { shopId: shop.id, isActive: true, deliveryEnabled: true, deliveryCapacity: { gt: 0 } },
    orderBy: { position: 'asc' },
  })
  assert.ok(window, 'seed an active pickup window with delivery capacity')
  const zone = await prisma.deliveryZone.findFirst({ where: { shopId: shop.id, isActive: true } })
  assert.ok(zone, 'seed at least one active delivery zone')
  const customerUser = await prisma.user.findUnique({
    where: { email: 'customer@thecakeatelier.test' },
  })
  assert.ok(customerUser, 'seed the demo customer login')
  const customer = await prisma.customerProfile.findFirst({
    where: { shopId: shop.id, userId: customerUser.id },
  })
  assert.ok(customer, 'seed a customer profile for the demo login')

  async function login(path, email, password) {
    const response = await request(app)
      .post(path)
      .set('X-Shop-Slug', shop.slug)
      .send({ email, password })
    assert.equal(response.status, 200, `${email} should sign in: ${response.text}`)
    return response.body.data.accessToken
  }

  const adminToken = await login('/api/v1/auth/login', 'owner@thecakeatelier.test', 'Atelier@12345')
  const customerToken = tokens.signAccessToken(customerUser)

  const holidays = await prisma.shopHoliday.findMany({
    where: { shopId: shop.id },
    select: { date: true },
  })
  const holidayDates = new Set(holidays.map((holiday) => dates.dateToISO(holiday.date)))
  let serviceDate = null
  for (let offset = Math.max(1, shop.preparationLeadDays); offset <= shop.maxAdvanceDays; offset += 1) {
    const iso = dates.addDaysISO(dates.todayISO(shop.timezone), offset)
    if (!iso || holidayDates.has(iso)) continue
    if (!shop.workingDays.includes(dates.isoToDate(iso).getUTCDay())) continue
    serviceDate = iso
    break
  }
  assert.ok(serviceDate, 'the demo bakery should have a bookable day')

  const created = []
  async function createOrder(marker) {
    const order = await prisma.order.create({
      data: {
        code: `TEST-RS-${marker}-${Date.now().toString(36).toUpperCase()}`,
        shopId: shop.id,
        customerId: customer.id,
        customerName: 'Reschedule Test',
        customerPhone: customer.phone,
        status: 'CONFIRMED',
        paymentStatus: 'PARTIALLY_PAID',
        fulfilment: 'PICKUP',
        subtotalPaise: 200_000,
        totalPaise: 200_000,
        advancePaise: 50_000,
        paidPaise: 50_000,
        balancePaise: 150_000,
        pickupDate: dates.isoToDate(serviceDate),
        pickupWindowId: window.id,
      },
    })
    created.push(order)
    return order
  }

  const address = {
    line1: '14 Reschedule Lane',
    area: zone.area,
    city: 'Pune',
    state: 'Maharashtra',
    pincode: zone.pincode,
  }
  const expectedFee = delivery.deliveryCharge(zone, 200_000).feePaise

  try {
    await t.test('admin switches pickup to delivery and back', async () => {
      const order = await createOrder('ADMIN')

      const toDelivery = await request(app)
        .post(`/api/v1/admin/reschedules/orders/${order.code}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Shop-Slug', shop.slug)
        .send({ fulfilment: 'DELIVERY', date: serviceDate, windowId: window.id, address })
      assert.equal(toDelivery.status, 200, toDelivery.text)

      let saved = await prisma.order.findUnique({
        where: { id: order.id },
        include: { deliveryReservation: true, pickupReservation: true },
      })
      assert.equal(saved.fulfilment, 'DELIVERY')
      assert.equal(saved.deliveryWindowId, window.id)
      assert.equal(saved.pickupWindowId, null)
      assert.equal(saved.deliveryFeePaise, expectedFee)
      assert.equal(saved.totalPaise, 200_000 + expectedFee)
      assert.equal(saved.balancePaise, 150_000 + expectedFee)
      assert.equal(saved.deliveryReservation?.status, 'CONFIRMED')
      assert.equal(saved.pickupReservation, null)

      const toPickup = await request(app)
        .post(`/api/v1/admin/reschedules/orders/${order.code}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Shop-Slug', shop.slug)
        .send({ fulfilment: 'PICKUP', date: serviceDate, windowId: window.id })
      assert.equal(toPickup.status, 200, toPickup.text)

      saved = await prisma.order.findUnique({
        where: { id: order.id },
        include: { deliveryReservation: true, pickupReservation: true },
      })
      assert.equal(saved.fulfilment, 'PICKUP')
      assert.equal(saved.pickupWindowId, window.id)
      assert.equal(saved.deliveryWindowId, null)
      assert.equal(saved.deliveryFeePaise, 0)
      assert.equal(saved.totalPaise, 200_000)
      assert.equal(saved.pickupReservation?.status, 'CONFIRMED')
      assert.equal(saved.deliveryReservation, null)
    })

    await t.test('a customer request waits for approval', async () => {
      const order = await createOrder('CUSTOMER')

      const requested = await request(app)
        .post(`/api/v1/customer/orders/${order.code}/reschedule-requests`)
        .set('Authorization', `Bearer ${customerToken}`)
        .set('X-Shop-Slug', shop.slug)
        .send({ fulfilment: 'DELIVERY', date: serviceDate, windowId: window.id, address })
      assert.equal(requested.status, 201, requested.text)
      assert.equal(requested.body.data.request.status, 'PENDING')

      let saved = await prisma.order.findUnique({ where: { id: order.id } })
      assert.equal(saved.fulfilment, 'PICKUP', 'nothing changes before the studio reviews')

      const pending = await request(app)
        .get('/api/v1/admin/reschedules?status=PENDING')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Shop-Slug', shop.slug)
      assert.equal(pending.status, 200, pending.text)
      const row = pending.body.data.requests.find((entry) => entry.id === requested.body.data.request.id)
      assert.ok(row, 'the request should be listed for the studio')

      const approved = await request(app)
        .post(`/api/v1/admin/reschedules/${row.id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Shop-Slug', shop.slug)
        .send({ adminNote: 'Approved in tests' })
      assert.equal(approved.status, 200, approved.text)
      assert.equal(approved.body.data.request.status, 'APPROVED')

      saved = await prisma.order.findUnique({ where: { id: order.id } })
      assert.equal(saved.fulfilment, 'DELIVERY')
      assert.equal(saved.deliveryWindowId, window.id)
      assert.equal(saved.deliveryFeePaise, expectedFee)
    })

    await t.test('a customer can withdraw a pending request', async () => {
      const order = await createOrder('WITHDRAW')

      const requested = await request(app)
        .post(`/api/v1/orders/${order.code}/reschedule-requests`)
        .set('X-Shop-Slug', shop.slug)
        .send({
          phone: customer.phone,
          fulfilment: 'DELIVERY',
          date: serviceDate,
          windowId: window.id,
          address,
        })
      assert.equal(requested.status, 201, requested.text)
      const requestId = requested.body.data.request.id

      const withdrawn = await request(app)
        .post(`/api/v1/orders/${order.code}/reschedule-requests/${requestId}/cancel`)
        .set('X-Shop-Slug', shop.slug)
        .send({ phone: customer.phone })
      assert.equal(withdrawn.status, 200, withdrawn.text)
      assert.equal(withdrawn.body.data.request.status, 'CANCELLED')

      let saved = await prisma.order.findUnique({ where: { id: order.id } })
      assert.equal(saved.fulfilment, 'PICKUP', 'withdrawing leaves the booking alone')

      const lateApproval = await request(app)
        .post(`/api/v1/admin/reschedules/${requestId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Shop-Slug', shop.slug)
        .send({})
      assert.equal(lateApproval.status, 409, lateApproval.text)

      const again = await request(app)
        .post(`/api/v1/orders/${order.code}/reschedule-requests/${requestId}/cancel`)
        .set('X-Shop-Slug', shop.slug)
        .send({ phone: customer.phone })
      assert.equal(again.status, 409, again.text)

      const wrongPhone = await request(app)
        .post(`/api/v1/orders/${order.code}/reschedule-requests/${requestId}/cancel`)
        .set('X-Shop-Slug', shop.slug)
        .send({ phone: '9800000000' })
      assert.equal(wrongPhone.status, 404, wrongPhone.text)

      // The signed-in customer route withdraws the same way.
      const second = await request(app)
        .post(`/api/v1/customer/orders/${order.code}/reschedule-requests`)
        .set('Authorization', `Bearer ${customerToken}`)
        .set('X-Shop-Slug', shop.slug)
        .send({ fulfilment: 'DELIVERY', date: serviceDate, windowId: window.id, address })
      assert.equal(second.status, 201, second.text)

      const signedInCancel = await request(app)
        .post(
          `/api/v1/customer/orders/${order.code}/reschedule-requests/${second.body.data.request.id}/cancel`,
        )
        .set('Authorization', `Bearer ${customerToken}`)
        .set('X-Shop-Slug', shop.slug)
      assert.equal(signedInCancel.status, 200, signedInCancel.text)
      assert.equal(signedInCancel.body.data.request.status, 'CANCELLED')
    })

    await t.test('delivery zone lead time is enforced', async () => {
      const order = await createOrder('LEAD')
      const originalLeadDays = zone.preparationLeadDays
      await prisma.deliveryZone.update({
        where: { id: zone.id },
        data: { preparationLeadDays: shop.preparationLeadDays + 1 },
      })
      try {
        const customerRequest = await request(app)
          .post(`/api/v1/orders/${order.code}/reschedule-requests`)
          .set('X-Shop-Slug', shop.slug)
          .send({
            phone: customer.phone,
            fulfilment: 'DELIVERY',
            date: serviceDate,
            windowId: window.id,
            address,
          })
        assert.equal(customerRequest.status, 400, customerRequest.text)
        assert.equal(customerRequest.body.error.code, 'RESCHEDULE_TOO_SOON')

        const adminMove = await request(app)
          .post(`/api/v1/admin/reschedules/orders/${order.code}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .set('X-Shop-Slug', shop.slug)
          .send({ fulfilment: 'DELIVERY', date: serviceDate, windowId: window.id, address })
        assert.equal(adminMove.status, 400, adminMove.text)
        assert.equal(adminMove.body.error.code, 'RESCHEDULE_TOO_SOON')

        const saved = await prisma.order.findUnique({ where: { id: order.id } })
        assert.equal(saved.fulfilment, 'PICKUP')
        assert.equal(saved.deliveryFeePaise, 0)
      } finally {
        await prisma.deliveryZone.update({
          where: { id: zone.id },
          data: { preparationLeadDays: originalLeadDays },
        })
      }
    })

    await t.test('a closed delivery window refuses the switch', async () => {
      const order = await createOrder('CLOSED')
      await prisma.pickupWindow.update({
        where: { id: window.id },
        data: { deliveryEnabled: false },
      })
      try {
        const response = await request(app)
          .post(`/api/v1/admin/reschedules/orders/${order.code}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .set('X-Shop-Slug', shop.slug)
          .send({ fulfilment: 'DELIVERY', date: serviceDate, windowId: window.id, address })
        assert.equal(response.status, 409, response.text)
        assert.equal(response.body.error.code, 'DELIVERY_WINDOW_CLOSED')

        const saved = await prisma.order.findUnique({ where: { id: order.id } })
        assert.equal(saved.fulfilment, 'PICKUP')
      } finally {
        await prisma.pickupWindow.update({
          where: { id: window.id },
          data: { deliveryEnabled: true },
        })
      }
    })
  } finally {
    for (const order of created) {
      await prisma.auditLog.deleteMany({ where: { entityId: order.id } })
      await prisma.orderStatusHistory.deleteMany({ where: { orderId: order.id } })
      await prisma.deliveryReservation.deleteMany({ where: { orderId: order.id } })
      await prisma.pickupReservation.deleteMany({ where: { orderId: order.id } })
      await prisma.orderRescheduleRequest.deleteMany({ where: { orderId: order.id } })
      await prisma.order.delete({ where: { id: order.id } })
    }
    await prisma.$disconnect()
  }
})
