import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import {
  clampCommissionBps,
  commissionAmount,
  commissionBase,
  commissionLedgerTotals,
  defaultDueDate,
  invoiceNumberFor,
  invoiceOutstandingPaise,
  invoiceStatusFor,
  resolveCommissionBps,
  settlementNumberFor,
  settlementTotals,
} from '../src/lib/billing.js'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'billing-tests-access-secret-0000001'
  process.env.JWT_REFRESH_SECRET ||= 'billing-tests-refresh-secret-000001'
}

test('commission applies to net merchandise only', () => {
  const order = {
    subtotalPaise: 200000,
    discountPaise: 20000,
    loyaltyDiscountPaise: 5000,
    deliveryFeePaise: 9900,
    totalPaise: 184900,
  }

  assert.equal(commissionBase(order), 175000)
  assert.equal(commissionAmount(commissionBase(order), 500), 8750)
  assert.equal(commissionAmount(200000, 300), 6000)
  assert.equal(commissionAmount(0, 500), 0)
  assert.equal(commissionAmount(100, 0), 0)
  // Rounds to the nearest paisa rather than truncating.
  assert.equal(commissionAmount(333, 500), 17)
  assert.equal(commissionBase({ subtotalPaise: 1000, discountPaise: 1200 }), 0)
})

test('commission rate precedence is shop, then plan, then default', () => {
  assert.deepEqual(resolveCommissionBps({ shopBps: 250, planBps: 600 }), {
    rateBps: 250,
    source: 'shop',
  })
  assert.deepEqual(resolveCommissionBps({ shopBps: null, planBps: 600 }), {
    rateBps: 600,
    source: 'plan',
  })
  assert.deepEqual(resolveCommissionBps({}), { rateBps: 500, source: 'default' })
  assert.equal(clampCommissionBps(9999), 2000)
  assert.equal(clampCommissionBps(-4), 0)
})

test('invoice helpers resolve outstanding balance and numbering', () => {
  assert.equal(invoiceOutstandingPaise({ totalPaise: 200000, paidPaise: 50000 }), 150000)
  assert.equal(invoiceOutstandingPaise({ totalPaise: 200000, paidPaise: 250000 }), 0)
  assert.equal(invoiceStatusFor(200000, 200000), 'PAID')
  assert.equal(invoiceStatusFor(200000, 199999), 'OPEN')

  assert.equal(invoiceNumberFor(new Date('2026-03-09T10:00:00Z'), 7), 'INV-202603-0007')
  assert.equal(settlementNumberFor(new Date('2026-12-01T00:00:00Z'), 12), 'SET-202612-0012')
  assert.equal(
    defaultDueDate(new Date('2026-03-01T00:00:00Z')).toISOString(),
    '2026-03-08T00:00:00.000Z',
  )
})

test('settlements batch signed charges and reversals', () => {
  const entries = [
    { type: 'CHARGE', status: 'PENDING', amountPaise: 8750 },
    { type: 'REVERSAL', status: 'PENDING', amountPaise: -8750 },
    { type: 'CHARGE', status: 'PENDING', amountPaise: 6000 },
  ]

  assert.deepEqual(settlementTotals(entries), { amountPaise: 6000, entryCount: 3 })
  assert.deepEqual(commissionLedgerTotals(entries), {
    chargedPaise: 14750,
    reversedPaise: -8750,
    collectedPaise: 0,
    outstandingPaise: 6000,
  })
})

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run billing API checks.'

test('invoices, commission and settlements at the API layer', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }] = await Promise.all([
    import('supertest'),
    import('../src/app.js'),
    import('../src/db/prisma.js'),
  ])

  const unique = randomUUID().slice(0, 8)
  const planCode = `bill-${unique}`
  const shopEmail = `billing-owner-${unique}@example.com`
  const customerEmail = `billing-customer-${unique}@example.com`

  let planId = null
  let shopId = null
  let shopSlug = null
  let customerUserId = null

  async function login(email, password) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password })
    assert.equal(response.status, 200, `${email} should sign in: ${response.text}`)
    return response.body.data.accessToken
  }

  const platformToken = await login('admin@cakeatelier.test', 'Platform@12345')
  const auth = (token) => ({ Authorization: `Bearer ${token}` })

  try {
    await t.test('issues plan-priced invoices and refuses invalid periods', async () => {
      const plan = await request(app)
        .post('/api/v1/platform/plans')
        .set(auth(platformToken))
        .send({
          code: planCode,
          name: `Billing ${unique}`,
          priceMonthlyPaise: 200000,
          priceAnnualPaise: 2000000,
          commissionBps: 250,
          features: { online_orders: true },
          limits: { products: 10, staff: 2, monthly_orders: 50, storage_mb: 20 },
        })
      assert.equal(plan.status, 201, plan.text)
      planId = plan.body.data.plan.id
      assert.equal(plan.body.data.plan.commissionBps, 250)

      const shop = await request(app)
        .post('/api/v1/platform/shops')
        .set(auth(platformToken))
        .send({
          name: `Billing Shop ${unique}`,
          ownerName: 'Billing Owner',
          ownerEmail: shopEmail,
          ownerPassword: 'BillingOwner@123',
          planCode,
          status: 'ACTIVE',
        })
      assert.equal(shop.status, 201, shop.text)
      shopId = shop.body.data.shop.id
      shopSlug = shop.body.data.shop.slug

      const invoice = await request(app)
        .post('/api/v1/platform/billing/invoices')
        .set(auth(platformToken))
        .send({ shopId, notes: 'First monthly period' })
      assert.equal(invoice.status, 201, invoice.text)
      const created = invoice.body.data.invoice
      assert.match(created.number, /^INV-\d{6}-\d{4}$/)
      assert.equal(created.subtotalPaise, 200000)
      assert.equal(created.totalPaise, 200000)
      assert.equal(created.status, 'OPEN')
      assert.equal(created.outstandingPaise, 200000)
      assert.equal(created.planCode, planCode)

      const discounted = await request(app)
        .post('/api/v1/platform/billing/invoices')
        .set(auth(platformToken))
        .send({ shopId, discountPaise: 50000, billingCycle: 'MONTHLY' })
      assert.equal(discounted.status, 201, discounted.text)
      assert.equal(discounted.body.data.invoice.totalPaise, 150000)

      const annual = await request(app)
        .post('/api/v1/platform/billing/invoices')
        .set(auth(platformToken))
        .send({ shopId, billingCycle: 'ANNUAL' })
      assert.equal(annual.status, 201, annual.text)
      assert.equal(annual.body.data.invoice.totalPaise, 2000000)

      const badPeriod = await request(app)
        .post('/api/v1/platform/billing/invoices')
        .set(auth(platformToken))
        .send({
          shopId,
          periodStart: '2026-05-01T00:00:00.000Z',
          periodEnd: '2026-04-01T00:00:00.000Z',
        })
      assert.equal(badPeriod.status, 400)
      assert.equal(badPeriod.body.error.code, 'INVOICE_PERIOD_INVALID')

      const voided = await request(app)
        .post(`/api/v1/platform/billing/invoices/${annual.body.data.invoice.id}/void`)
        .set(auth(platformToken))
      assert.equal(voided.status, 200, voided.text)
      assert.equal(voided.body.data.invoice.status, 'VOID')

      const voidPayment = await request(app)
        .post(`/api/v1/platform/billing/invoices/${annual.body.data.invoice.id}/payments`)
        .set(auth(platformToken))
        .send({ amountPaise: 100 })
      assert.equal(voidPayment.status, 409)
    })

    await t.test('records, rejects and verifies subscription payments', async () => {
      const invoice = await request(app)
        .post('/api/v1/platform/billing/invoices')
        .set(auth(platformToken))
        .send({ shopId })
      assert.equal(invoice.status, 201, invoice.text)
      const invoiceId = invoice.body.data.invoice.id

      const rejected = await request(app)
        .post(`/api/v1/platform/billing/invoices/${invoiceId}/payments`)
        .set(auth(platformToken))
        .send({ amountPaise: 50000, method: 'BANK_TRANSFER', reference: `UTR-${unique}` })
      assert.equal(rejected.status, 201, rejected.text)

      const reject = await request(app)
        .post(
          `/api/v1/platform/billing/invoices/${invoiceId}/payments/${rejected.body.data.payment.id}/verify`,
        )
        .set(auth(platformToken))
        .send({ approve: false, note: 'Reference did not match' })
      assert.equal(reject.status, 200, reject.text)
      assert.equal(reject.body.data.payment.status, 'REJECTED')
      assert.equal(reject.body.data.invoice.paidPaise, 0)
      assert.equal(reject.body.data.invoice.status, 'OPEN')

      const payment = await request(app)
        .post(`/api/v1/platform/billing/invoices/${invoiceId}/payments`)
        .set(auth(platformToken))
        .send({ amountPaise: 200000, method: 'UPI', reference: `UPI-${unique}` })
      assert.equal(payment.status, 201, payment.text)
      assert.equal(payment.body.data.invoice.pendingVerificationPaise, 200000)

      const doubleRecord = await request(app)
        .post(`/api/v1/platform/billing/invoices/${invoiceId}/payments`)
        .set(auth(platformToken))
        .send({ amountPaise: 100 })
      assert.equal(doubleRecord.status, 409)
      assert.equal(doubleRecord.body.error.code, 'INVOICE_PAYMENT_PENDING')

      const verify = await request(app)
        .post(
          `/api/v1/platform/billing/invoices/${invoiceId}/payments/${payment.body.data.payment.id}/verify`,
        )
        .set(auth(platformToken))
        .send({ approve: true })
      assert.equal(verify.status, 200, verify.text)
      assert.equal(verify.body.data.invoice.status, 'PAID')
      assert.equal(verify.body.data.invoice.paidPaise, 200000)
      assert.equal(verify.body.data.invoice.outstandingPaise, 0)

      const voidPaid = await request(app)
        .post(`/api/v1/platform/billing/invoices/${invoiceId}/void`)
        .set(auth(platformToken))
      assert.equal(voidPaid.status, 409)
      assert.equal(voidPaid.body.error.code, 'INVOICE_HAS_PAYMENTS')

      const verifiedHistory = await request(app)
        .get(`/api/v1/platform/billing/payments?shopId=${shopId}&status=VERIFIED`)
        .set(auth(platformToken))
      assert.equal(verifiedHistory.status, 200)
      assert.ok(verifiedHistory.body.data.payments.length >= 1)

      const invoiceList = await request(app)
        .get(`/api/v1/platform/billing/invoices?shopId=${shopId}`)
        .set(auth(platformToken))
      assert.equal(invoiceList.status, 200)
      assert.ok(invoiceList.body.data.invoices.some((item) => item.id === invoiceId))
    })

    await t.test('accrues commission on completion and reverses without editing history', async () => {
      const owner = await prisma.user.findUnique({ where: { email: shopEmail } })
      const ownerToken = await login(shopEmail, 'BillingOwner@123')
      const customer = await prisma.user.create({
        data: {
          email: customerEmail,
          name: 'Billing Customer',
          passwordHash: 'not-used-by-this-test',
        },
      })
      customerUserId = customer.id
      const profile = await prisma.customerProfile.create({
        data: {
          shopId,
          userId: customer.id,
          name: 'Billing Customer',
          phone: '9876500001',
          email: customerEmail,
        },
      })
      const order = await prisma.order.create({
        data: {
          code: `BILL-${unique.toUpperCase()}`,
          shopId,
          customerId: profile.id,
          customerName: 'Billing Customer',
          customerPhone: '9876500001',
          status: 'CONFIRMED',
          paymentStatus: 'PAID',
          subtotalPaise: 100000,
          discountPaise: 10000,
          loyaltyDiscountPaise: 5000,
          deliveryFeePaise: 5000,
          totalPaise: 95000,
          advancePaise: 30000,
          balancePaise: 65000,
          paidPaise: 95000,
        },
      })
      const completed = await request(app)
        .patch(`/api/v1/admin/orders/${order.code}/status`)
        .set(auth(ownerToken))
        .set('X-Shop-Slug', shopSlug)
        .send({ status: 'COMPLETED' })
      assert.equal(completed.status, 200, completed.text)

      const charge = await prisma.commissionEntry.findFirst({
        where: { orderId: order.id, type: 'CHARGE' },
      })
      assert.ok(charge, `${owner.email} completion should create a charge`)
      assert.equal(charge.basePaise, 85000)
      assert.equal(charge.rateBps, 250)
      assert.equal(charge.amountPaise, 2125)
      assert.equal(charge.status, 'PENDING')

      const repeated = await request(app)
        .patch(`/api/v1/admin/orders/${order.code}/status`)
        .set(auth(ownerToken))
        .set('X-Shop-Slug', shopSlug)
        .send({ status: 'COMPLETED' })
      assert.equal(repeated.status, 409)
      const chargeCount = await prisma.commissionEntry.count({
        where: { orderId: order.id, type: 'CHARGE' },
      })
      assert.equal(chargeCount, 1)

      const reversed = await request(app)
        .post(`/api/v1/platform/billing/commissions/${charge.id}/reverse`)
        .set(auth(platformToken))
        .send({ reason: 'Customer refunded after completion' })
      assert.equal(reversed.status, 200, reversed.text)
      assert.equal(reversed.body.data.entry.type, 'REVERSAL')
      assert.equal(reversed.body.data.entry.amountPaise, -2125)
      assert.equal(reversed.body.data.entry.reversesEntryId, charge.id)

      const again = await request(app)
        .post(`/api/v1/platform/billing/commissions/${charge.id}/reverse`)
        .set(auth(platformToken))
        .send({})
      assert.equal(again.status, 409)
    })

    await t.test('settles charges and reversals into signed settlement records', async () => {
      const now = new Date()
      const periodStart = new Date(now.getTime() - 2 * 86_400_000).toISOString()
      const periodEnd = new Date(now.getTime() + 86_400_000).toISOString()

      const settlement = await request(app)
        .post('/api/v1/platform/billing/settlements')
        .set(auth(platformToken))
        .send({
          shopId,
          periodStart,
          periodEnd,
          method: 'BANK_TRANSFER',
          reference: `SETTLE-${unique}`,
        })
      assert.equal(settlement.status, 201, settlement.text)
      assert.equal(settlement.body.data.settlement.amountPaise, 0)
      assert.equal(settlement.body.data.settlement.entryCount, 2)

      const collected = await prisma.commissionEntry.findMany({
        where: { shopId, settlementId: settlement.body.data.settlement.id },
      })
      assert.equal(collected.length, 2)
      assert.ok(collected.every((entry) => entry.status === 'COLLECTED'))

      const empty = await request(app)
        .post('/api/v1/platform/billing/settlements')
        .set(auth(platformToken))
        .send({ shopId, periodStart, periodEnd })
      assert.equal(empty.status, 400)
      assert.equal(empty.body.error.code, 'NOTHING_TO_SETTLE')

      const ledger = await request(app)
        .get(`/api/v1/platform/billing/commissions?shopId=${shopId}`)
        .set(auth(platformToken))
      assert.equal(ledger.status, 200)
      assert.equal(ledger.body.data.entries.length, 2)
      assert.equal(ledger.body.data.summary.pendingPaise, 0)
      assert.equal(ledger.body.data.summary.collectedPaise, 0)

      const detail = await request(app)
        .get(`/api/v1/platform/billing/shops/${shopId}`)
        .set(auth(platformToken))
      assert.equal(detail.status, 200)
      assert.equal(detail.body.data.billing.shop.commissionRate.source, 'plan')
      assert.equal(detail.body.data.billing.shop.commissionRate.rateBps, 250)
      assert.equal(detail.body.data.billing.invoices.length, 4)
      assert.equal(detail.body.data.billing.settlements.length, 1)
      assert.ok(detail.body.data.billing.paymentHistory.length >= 2)
    })

    await t.test('reports subscription and commission revenue by shop', async () => {
      const summary = await request(app)
        .get('/api/v1/platform/billing/summary')
        .set(auth(platformToken))
      assert.equal(summary.status, 200, summary.text)
      const revenue = summary.body.data.revenue
      // The paid and discounted invoices count; the voided annual invoice does not.
      assert.ok(revenue.totals.invoicedPaise >= 550000)
      assert.ok(Array.isArray(revenue.series))
      assert.ok(revenue.series.length >= 1)

      const row = revenue.shops.find((item) => item.shop.id === shopId)
      assert.ok(row)
      assert.ok(row.invoiceCollectedPaise >= 200000)
      assert.equal(row.commissionEarnedPaise, 2125)
      assert.equal(row.commissionReversedPaise, -2125)
      assert.equal(row.commissionOutstandingPaise, 0)
      assert.equal(row.settledPaise, 0)
    })

    await t.test('lets the platform override a shop commission rate', async () => {
      const updated = await request(app)
        .patch(`/api/v1/platform/shops/${shopId}/commission`)
        .set(auth(platformToken))
        .send({ commissionBps: 450 })
      assert.equal(updated.status, 200, updated.text)
      assert.equal(updated.body.data.shop.commissionBps, 450)

      const detail = await request(app)
        .get(`/api/v1/platform/billing/shops/${shopId}`)
        .set(auth(platformToken))
      assert.equal(detail.body.data.billing.shop.commissionRate.source, 'shop')

      const cleared = await request(app)
        .patch(`/api/v1/platform/shops/${shopId}/commission`)
        .set(auth(platformToken))
        .send({ commissionBps: null })
      assert.equal(cleared.status, 200, cleared.text)
      assert.equal(cleared.body.data.shop.commissionBps, null)
    })
  } finally {
    if (shopId) {
      await prisma.commissionEntry.deleteMany({ where: { shopId } })
      await prisma.settlement.deleteMany({ where: { shopId } })
      await prisma.subscriptionInvoice.deleteMany({ where: { shopId } })
      await prisma.order.deleteMany({ where: { shopId } })
      await prisma.customerProfile.deleteMany({ where: { shopId } })
      await prisma.subscription.deleteMany({ where: { shopId } })
      await prisma.shop.deleteMany({ where: { id: shopId } })
    }
    if (customerUserId) {
      await prisma.user.deleteMany({ where: { id: customerUserId } })
    }
    const owner = await prisma.user.findUnique({ where: { email: shopEmail } })
    if (owner) await prisma.user.deleteMany({ where: { id: owner.id } })
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } }).catch(() => {})
    await prisma.$disconnect()
  }
})
