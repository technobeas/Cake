import assert from 'node:assert/strict'
import test from 'node:test'
import {
  invoiceBalances,
  latestSubscriptionPerShop,
  monthlyRecurring,
  shopStatusCounts,
} from '../src/lib/platformMetrics.js'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'dashboard-tests-access-secret-00001'
  process.env.JWT_REFRESH_SECRET ||= 'dashboard-tests-refresh-secret-0001'
}

const subscription = (overrides) => ({
  shopId: 'shop-1',
  status: 'ACTIVE',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  plan: { code: 'growth', name: 'Growth', priceMonthlyPaise: 249900 },
  ...overrides,
})

test('the newest live subscription per shop is the one that counts', () => {
  const older = subscription({ createdAt: new Date('2025-06-01T00:00:00.000Z') })
  const newer = subscription({
    status: 'TRIALING',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    plan: { code: 'atelier', name: 'Atelier', priceMonthlyPaise: 499900 },
  })

  const latest = latestSubscriptionPerShop([older, newer])
  assert.equal(latest.length, 1)
  assert.equal(latest[0].status, 'TRIALING')
  assert.equal(latest[0].plan.code, 'atelier')

  // Two shops with several rows each never double-count.
  const recurring = monthlyRecurring([
    subscription({ shopId: 'a', createdAt: new Date('2025-01-01') }),
    subscription({ shopId: 'a', createdAt: new Date('2026-02-01') }),
    subscription({
      shopId: 'b',
      createdAt: new Date('2025-01-01'),
      plan: { code: 'atelier', name: 'Atelier', priceMonthlyPaise: 499900 },
    }),
  ])
  assert.equal(recurring.payingShops, 2)
  assert.equal(recurring.liveShops, 2)
  assert.equal(recurring.mrrPaise, 249900 + 499900)
  assert.equal(recurring.arrPaise, (249900 + 499900) * 12)
})

test('trials are pipeline, not monthly recurring revenue', () => {
  const recurring = monthlyRecurring([
    subscription({ shopId: 'paying', status: 'ACTIVE' }),
    subscription({
      shopId: 'paying-overdue',
      status: 'PAST_DUE',
      plan: { code: 'growth', name: 'Growth', priceMonthlyPaise: 100000 },
    }),
    subscription({ shopId: 'trial', status: 'TRIALING' }),
  ])

  assert.equal(recurring.mrrPaise, 249900 + 100000)
  assert.equal(recurring.trialMrrPaise, 249900)
  assert.equal(recurring.payingShops, 2)
  assert.equal(recurring.trialShops, 1)
  assert.equal(recurring.arrPaise, recurring.mrrPaise * 12)

  const growth = recurring.byPlan.find((plan) => plan.code === 'growth')
  assert.equal(growth.shops, 3)
  assert.equal(growth.mrrPaise, 249900 + 100000)
  assert.equal(growth.trialMrrPaise, 249900)
})

test('dues count open invoices only, and split out what is overdue', () => {
  const now = new Date('2026-11-12T00:00:00.000Z')
  const balances = invoiceBalances(
    [
      { status: 'OPEN', totalPaise: 100000, paidPaise: 25000, dueDate: new Date('2026-11-01') },
      { status: 'OPEN', totalPaise: 50000, paidPaise: 0, dueDate: new Date('2026-12-01') },
      { status: 'PAID', totalPaise: 40000, paidPaise: 40000, dueDate: new Date('2026-10-01') },
      { status: 'VOID', totalPaise: 90000, paidPaise: 0, dueDate: new Date('2026-10-01') },
      // A payment over the total cannot create a credit on the dashboard.
      { status: 'OPEN', totalPaise: 1000, paidPaise: 5000, dueDate: new Date('2026-10-01') },
    ],
    now,
  )

  assert.equal(balances.outstandingPaise, 125000)
  assert.equal(balances.overduePaise, 75000)
  assert.equal(balances.overdueCount, 1)
  assert.deepEqual(invoiceBalances([], now), {
    outstandingPaise: 0,
    overduePaise: 0,
    overdueCount: 0,
  })
})

test('shop status counts always carry every status', () => {
  const counts = shopStatusCounts(
    [
      { status: 'ACTIVE', _count: { _all: 3 } },
      { status: 'TRIAL', _count: { _all: 2 } },
    ],
    ['ACTIVE', 'TRIAL', 'SUSPENDED'],
  )

  assert.deepEqual(counts, { ACTIVE: 3, TRIAL: 2, SUSPENDED: 0 })
})

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run overview API checks.'

test('the platform overview agrees with the ledger and shop tables', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }] = await Promise.all([
    import('supertest'),
    import('../src/app.js'),
    import('../src/db/prisma.js'),
  ])

  async function login(email, password) {
    const response = await request(app).post('/api/v1/auth/login').send({ email, password })
    assert.equal(response.status, 200, `${email} should sign in: ${response.text}`)
    return response.body.data.accessToken
  }

  const platformToken = await login('admin@cakeatelier.test', 'Platform@12345')
  const auth = { Authorization: `Bearer ${platformToken}` }

  await t.test('requires a platform session', async () => {
    const response = await request(app).get('/api/v1/platform/overview')
    assert.equal(response.status, 401)
  })

  await t.test('reports shops, subscriptions and dues from the same rows', async () => {
    const response = await request(app).get('/api/v1/platform/overview').set(auth)
    assert.equal(response.status, 200, response.text)
    const overview = response.body.data.overview

    // Shop counts match the summary endpoint and the table itself.
    const summary = await request(app).get('/api/v1/platform/summary').set(auth)
    assert.equal(summary.status, 200, summary.text)
    assert.equal(overview.shops.total, summary.body.data.summary.total)
    assert.deepEqual(overview.shops.byStatus, summary.body.data.summary.byStatus)

    // MRR resolves from the newest live subscription per bakery.
    const liveSubscriptions = await prisma.subscription.findMany({
      where: { status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] } },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    })
    const expected = monthlyRecurring(liveSubscriptions)
    assert.equal(overview.revenue.mrrPaise, expected.mrrPaise)
    assert.equal(overview.revenue.arrPaise, expected.mrrPaise * 12)
    assert.equal(overview.revenue.trialMrrPaise, expected.trialMrrPaise)

    // Dues come from open invoices, dues overdue from their due date.
    const openInvoices = await prisma.subscriptionInvoice.findMany({
      where: { status: 'OPEN' },
      select: { status: true, totalPaise: true, paidPaise: true, dueDate: true },
    })
    const balances = invoiceBalances(openInvoices)
    assert.equal(overview.revenue.outstandingDuesPaise, balances.outstandingPaise)
    assert.equal(overview.revenue.overdueDuesPaise, balances.overduePaise)
    assert.equal(overview.revenue.overdueInvoiceCount, balances.overdueCount)
    assert.equal(overview.attention.overdueInvoices.length <= 6, true)

    // Collections count verified payments only.
    const verified = await prisma.invoicePayment.aggregate({
      _sum: { amountPaise: true },
      where: { status: 'VERIFIED' },
    })
    assert.equal(overview.revenue.subscriptionCollectedPaise, verified._sum.amountPaise ?? 0)

    // Commission splits by ledger status and nets reversals.
    const [charged, reversed, collected, pending] = await Promise.all([
      prisma.commissionEntry.aggregate({
        _sum: { amountPaise: true },
        where: { type: 'CHARGE' },
      }),
      prisma.commissionEntry.aggregate({
        _sum: { amountPaise: true },
        where: { type: 'REVERSAL' },
      }),
      prisma.commissionEntry.aggregate({
        _sum: { amountPaise: true },
        where: { status: 'COLLECTED' },
      }),
      prisma.commissionEntry.aggregate({
        _sum: { amountPaise: true },
        where: { status: 'PENDING' },
      }),
    ])
    assert.equal(overview.revenue.commissionChargedPaise, charged._sum.amountPaise ?? 0)
    assert.equal(overview.revenue.commissionReversedPaise, reversed._sum.amountPaise ?? 0)
    assert.equal(
      overview.revenue.commissionNetPaise,
      (charged._sum.amountPaise ?? 0) + (reversed._sum.amountPaise ?? 0),
    )
    assert.equal(overview.revenue.commissionCollectedPaise, collected._sum.amountPaise ?? 0)
    assert.equal(overview.revenue.commissionPendingPaise, pending._sum.amountPaise ?? 0)

    // Orders and GMV match the order table.
    const [orderTotal, gmv] = await Promise.all([
      prisma.order.count(),
      prisma.order.aggregate({
        _sum: { totalPaise: true },
        where: { status: { notIn: ['CANCELLED', 'REFUNDED'] } },
      }),
    ])
    assert.equal(overview.orders.total, orderTotal)
    assert.equal(overview.orders.gmvPaise, gmv._sum.totalPaise ?? 0)

    // The series covers six months and the plan split adds up to MRR.
    assert.equal(overview.series.length, 6)
    const planMrr = overview.plans.reduce((total, plan) => total + plan.mrrPaise, 0)
    const planTrials = overview.plans.reduce((total, plan) => total + plan.trialMrrPaise, 0)
    assert.equal(planMrr, overview.revenue.mrrPaise)
    assert.equal(planTrials, overview.revenue.trialMrrPaise)
  })
})
