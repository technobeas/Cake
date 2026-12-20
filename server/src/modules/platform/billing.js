import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import {
  commissionLedgerTotals,
  defaultDueDate,
  invoiceNumberFor,
  invoiceOutstandingPaise,
  invoiceStatusFor,
  settlementNumberFor,
  settlementTotals,
} from '../../lib/billing.js'
import {
  commissionContextFor,
  reverseOrderCommission,
} from '../../lib/commissionLedger.js'

const LIVE_STATUSES = ['TRIALING', 'ACTIVE', 'PAST_DUE']
const DAY_MS = 24 * 60 * 60 * 1000

const invoiceInclude = {
  shop: { select: { id: true, slug: true, name: true } },
  payments: {
    orderBy: { createdAt: 'desc' },
    include: {
      recordedBy: { select: { id: true, name: true } },
      verifiedBy: { select: { id: true, name: true } },
    },
  },
}

const commissionInclude = {
  shop: { select: { id: true, slug: true, name: true } },
  order: { select: { id: true, code: true, status: true, totalPaise: true } },
}

const settlementInclude = {
  shop: { select: { id: true, slug: true, name: true } },
  _count: { select: { entries: true } },
}

function serializeInvoicePayment(payment) {
  return {
    id: payment.id,
    invoiceId: payment.invoiceId,
    amountPaise: payment.amountPaise,
    method: payment.method,
    status: payment.status,
    reference: payment.reference ?? null,
    note: payment.note ?? null,
    recordedBy: payment.recordedBy ?? null,
    verifiedBy: payment.verifiedBy ?? null,
    verifiedAt: payment.verifiedAt ?? null,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  }
}

export function serializeInvoice(invoice) {
  const payments = invoice.payments ?? []
  const pendingVerificationPaise = payments
    .filter((payment) => payment.status === 'AWAITING_VERIFICATION')
    .reduce((total, payment) => total + payment.amountPaise, 0)

  return {
    id: invoice.id,
    number: invoice.number,
    shop: invoice.shop ?? null,
    planCode: invoice.planCode,
    planName: invoice.planName,
    billingCycle: invoice.billingCycle,
    periodStart: invoice.periodStart,
    periodEnd: invoice.periodEnd,
    issuedAt: invoice.issuedAt,
    dueDate: invoice.dueDate,
    subtotalPaise: invoice.subtotalPaise,
    discountPaise: invoice.discountPaise,
    totalPaise: invoice.totalPaise,
    paidPaise: invoice.paidPaise,
    outstandingPaise: invoiceOutstandingPaise(invoice),
    pendingVerificationPaise,
    status: invoice.status,
    isOverdue:
      invoice.status === 'OPEN' &&
      invoice.paidPaise < invoice.totalPaise &&
      new Date(invoice.dueDate) < new Date(),
    notes: invoice.notes ?? null,
    payments: payments.map(serializeInvoicePayment),
    paymentCount: invoice._count?.payments ?? payments.length,
    createdAt: invoice.createdAt,
    updatedAt: invoice.updatedAt,
  }
}

function serializeCommissionEntry(entry) {
  return {
    id: entry.id,
    shop: entry.shop ?? null,
    orderId: entry.orderId ?? null,
    orderCode: entry.orderCode,
    order: entry.order ?? null,
    type: entry.type,
    status: entry.status,
    basePaise: entry.basePaise,
    rateBps: entry.rateBps,
    amountPaise: entry.amountPaise,
    earnedAt: entry.earnedAt,
    collectedAt: entry.collectedAt ?? null,
    settlementId: entry.settlementId ?? null,
    reversesEntryId: entry.reversesEntryId ?? null,
    note: entry.note ?? null,
    createdAt: entry.createdAt,
  }
}

function serializeSettlement(settlement) {
  return {
    id: settlement.id,
    number: settlement.number,
    shop: settlement.shop ?? null,
    periodStart: settlement.periodStart,
    periodEnd: settlement.periodEnd,
    status: settlement.status,
    amountPaise: settlement.amountPaise,
    entryCount: settlement.entryCount,
    method: settlement.method,
    reference: settlement.reference ?? null,
    notes: settlement.notes ?? null,
    settledAt: settlement.settledAt,
    createdAt: settlement.createdAt,
  }
}

function parseDate(value, field) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw ApiError.badRequest('INVALID_DATE', `${field} is not a valid date.`)
  }
  return date
}

function monthWindow(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
  return { start, end }
}

async function nextDocumentNumber({ model, date, formatter }) {
  const { start, end } = monthWindow(date)
  const count = await model.count({ where: { createdAt: { gte: start, lt: end } } })
  return formatter(date, count + 1)
}

async function latestSubscription(shopId, subscriptionId = null, client = prisma) {
  if (subscriptionId) {
    const subscription = await client.subscription.findFirst({
      where: { id: subscriptionId, shopId },
      include: { plan: true },
    })
    if (!subscription) {
      throw ApiError.notFound('SUBSCRIPTION_NOT_FOUND', 'That subscription does not exist.')
    }
    return subscription
  }

  return client.subscription.findFirst({
    where: { shopId, status: { in: LIVE_STATUSES } },
    orderBy: { createdAt: 'desc' },
    include: { plan: true },
  })
}

export async function createSubscriptionInvoice(body, { actorUserId, ip }) {
  const shop = await prisma.shop.findUnique({
    where: { id: body.shopId },
    select: { id: true, name: true, slug: true },
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')

  const subscription = await latestSubscription(shop.id, body.subscriptionId ?? null)
  if (!subscription) {
    throw ApiError.badRequest(
      'NO_SUBSCRIPTION',
      'This bakery has no live subscription. Assign a plan before invoicing.',
    )
  }

  const plan = subscription.plan
  const billingCycle = body.billingCycle ?? 'MONTHLY'
  const subtotalPaise =
    billingCycle === 'ANNUAL' ? plan.priceAnnualPaise : plan.priceMonthlyPaise
  if (subtotalPaise == null) {
    throw ApiError.badRequest(
      'ANNUAL_PRICE_MISSING',
      `${plan.name} has no annual price. Add one before issuing an annual invoice.`,
    )
  }

  const discountPaise = body.discountPaise ?? 0
  if (discountPaise > subtotalPaise) {
    throw ApiError.badRequest('INVOICE_DISCOUNT_INVALID', 'The discount cannot exceed the plan price.')
  }
  const totalPaise = subtotalPaise - discountPaise

  const issuedAt = new Date()
  const periodStart = body.periodStart
    ? parseDate(body.periodStart, 'periodStart')
    : subscription.currentPeriodStart
  const periodEnd = body.periodEnd
    ? parseDate(body.periodEnd, 'periodEnd')
    : subscription.currentPeriodEnd
  if (periodEnd <= periodStart) {
    throw ApiError.badRequest('INVOICE_PERIOD_INVALID', 'The period end must be after its start.')
  }
  const dueDate = body.dueDate ? parseDate(body.dueDate, 'dueDate') : defaultDueDate(issuedAt)
  if (dueDate < issuedAt) {
    throw ApiError.badRequest('INVOICE_DUE_INVALID', 'The due date cannot be in the past.')
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const number = await nextDocumentNumber({
      model: prisma.subscriptionInvoice,
      date: issuedAt,
      formatter: invoiceNumberFor,
    })

    try {
      const invoice = await prisma.$transaction(async (tx) => {
        const created = await tx.subscriptionInvoice.create({
          data: {
            number,
            shopId: shop.id,
            subscriptionId: subscription.id,
            planId: plan.id,
            planCode: plan.code,
            planName: plan.name,
            billingCycle,
            periodStart,
            periodEnd,
            issuedAt,
            dueDate,
            subtotalPaise,
            discountPaise,
            totalPaise,
            status: 'OPEN',
            notes: body.notes || null,
            createdByUserId: actorUserId,
          },
          include: invoiceInclude,
        })

        await tx.auditLog.create({
          data: {
            actorUserId,
            shopId: shop.id,
            action: 'billing.invoice_created',
            entity: 'subscription_invoice',
            entityId: created.id,
            metadata: {
              number: created.number,
              planCode: plan.code,
              billingCycle,
              totalPaise,
              periodStart,
              periodEnd,
            },
            ip,
          },
        })

        return created
      })
      return serializeInvoice(invoice)
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        attempt < 2
      if (!retryable) throw error
    }
  }

  throw ApiError.conflict('INVOICE_NUMBER_BUSY', 'Another invoice was issued. Please try again.')
}

export async function listSubscriptionInvoices({
  shopId = '',
  status = '',
  q = '',
  from = '',
  to = '',
  page = 1,
  limit = 20,
} = {}) {
  const where = {
    ...(shopId ? { shopId } : {}),
    ...(status ? { status } : {}),
    ...(from || to
      ? {
          issuedAt: {
            ...(from ? { gte: parseDate(from, 'from') } : {}),
            ...(to ? { lte: new Date(parseDate(to, 'to').getTime() + DAY_MS - 1) } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { number: { contains: q, mode: 'insensitive' } },
            { planName: { contains: q, mode: 'insensitive' } },
            { shop: { name: { contains: q, mode: 'insensitive' } } },
            { shop: { slug: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }

  const [invoices, total] = await Promise.all([
    prisma.subscriptionInvoice.findMany({
      where,
      include: invoiceInclude,
      orderBy: [{ issuedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.subscriptionInvoice.count({ where }),
  ])

  return {
    invoices: invoices.map(serializeInvoice),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  }
}

export async function recordInvoicePayment(invoiceId, body, { actorUserId, ip }) {
  const invoice = await prisma.subscriptionInvoice.findUnique({
    where: { id: invoiceId },
    include: invoiceInclude,
  })
  if (!invoice) throw ApiError.notFound('INVOICE_NOT_FOUND', 'That invoice does not exist.')
  if (invoice.status === 'VOID') {
    throw ApiError.conflict('INVOICE_VOID', 'This invoice has been voided.')
  }
  if (invoice.status === 'PAID') {
    throw ApiError.conflict('INVOICE_PAID', 'This invoice is already fully paid.')
  }

  const pending = invoice.payments
    .filter((payment) => payment.status === 'AWAITING_VERIFICATION')
    .reduce((total, payment) => total + payment.amountPaise, 0)
  const outstanding = invoiceOutstandingPaise(invoice) - pending
  if (outstanding <= 0) {
    throw ApiError.conflict(
      'INVOICE_PAYMENT_PENDING',
      'A payment is already awaiting verification for the full balance.',
    )
  }

  const amountPaise = body.amountPaise ?? outstanding
  if (amountPaise <= 0 || amountPaise > outstanding) {
    throw ApiError.badRequest(
      'INVOICE_PAYMENT_INVALID',
      `Record between ₹1 and ₹${Math.round(outstanding / 100).toLocaleString('en-IN')}.`,
    )
  }

  const payment = await prisma.$transaction(async (tx) => {
    const created = await tx.invoicePayment.create({
      data: {
        invoiceId: invoice.id,
        amountPaise,
        method: body.method ?? 'UPI',
        status: 'AWAITING_VERIFICATION',
        reference: body.reference || null,
        note: body.note || null,
        recordedByUserId: actorUserId,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: invoice.shopId,
        action: 'billing.invoice_payment_recorded',
        entity: 'invoice_payment',
        entityId: created.id,
        metadata: {
          invoiceNumber: invoice.number,
          amountPaise,
          method: created.method,
          reference: created.reference,
        },
        ip,
      },
    })

    return created
  })

  const saved = await prisma.subscriptionInvoice.findUnique({
    where: { id: invoice.id },
    include: invoiceInclude,
  })
  return { invoice: serializeInvoice(saved), payment: serializeInvoicePayment(payment) }
}

export async function verifyInvoicePayment(invoiceId, paymentId, body, { actorUserId, ip }) {
  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.invoicePayment.findFirst({
      where: { id: paymentId, invoiceId },
      include: { invoice: true },
    })
    if (!payment) {
      throw ApiError.notFound('INVOICE_PAYMENT_NOT_FOUND', 'That payment does not exist.')
    }
    if (payment.status !== 'AWAITING_VERIFICATION') {
      throw ApiError.conflict(
        'INVOICE_PAYMENT_REVIEWED',
        `This payment is already ${payment.status.toLowerCase().replaceAll('_', ' ')}.`,
      )
    }
    if (payment.invoice.status === 'VOID') {
      throw ApiError.conflict('INVOICE_VOID', 'This invoice has been voided.')
    }

    const now = new Date()

    if (!body.approve) {
      const rejected = await tx.invoicePayment.update({
        where: { id: payment.id },
        data: {
          status: 'REJECTED',
          note: body.note || payment.note,
          verifiedByUserId: actorUserId,
          verifiedAt: now,
        },
      })

      await tx.auditLog.create({
        data: {
          actorUserId,
          shopId: payment.invoice.shopId,
          action: 'billing.invoice_payment_rejected',
          entity: 'invoice_payment',
          entityId: rejected.id,
          metadata: { invoiceNumber: payment.invoice.number, note: body.note ?? null },
          ip,
        },
      })

      return { invoice: payment.invoice, payment: rejected }
    }

    const paidPaise = payment.invoice.paidPaise + payment.amountPaise
    const status = invoiceStatusFor(payment.invoice.totalPaise, paidPaise)

    const verified = await tx.invoicePayment.update({
      where: { id: payment.id },
      data: {
        status: 'VERIFIED',
        note: body.note || payment.note,
        verifiedByUserId: actorUserId,
        verifiedAt: now,
      },
    })

    const invoice = await tx.subscriptionInvoice.update({
      where: { id: payment.invoice.id },
      data: { paidPaise, status },
    })

    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: payment.invoice.shopId,
        action: status === 'PAID' ? 'billing.invoice_paid' : 'billing.invoice_payment_verified',
        entity: 'subscription_invoice',
        entityId: invoice.id,
        metadata: {
          invoiceNumber: invoice.number,
          paymentId: payment.id,
          amountPaise: payment.amountPaise,
          paidPaise,
          totalPaise: invoice.totalPaise,
          status,
        },
        ip,
      },
    })

    return { invoice, payment: verified }
  })

  const saved = await prisma.subscriptionInvoice.findUnique({
    where: { id: result.invoice.id },
    include: invoiceInclude,
  })
  return { invoice: serializeInvoice(saved), payment: serializeInvoicePayment(result.payment) }
}

export async function voidSubscriptionInvoice(invoiceId, { actorUserId, ip }) {
  const invoice = await prisma.subscriptionInvoice.findUnique({
    where: { id: invoiceId },
    include: { payments: true },
  })
  if (!invoice) throw ApiError.notFound('INVOICE_NOT_FOUND', 'That invoice does not exist.')
  if (invoice.status === 'VOID') return serializeInvoice(invoice)

  const verified = invoice.payments.some((payment) => payment.status === 'VERIFIED')
  if (verified || invoice.paidPaise > 0) {
    throw ApiError.conflict(
      'INVOICE_HAS_PAYMENTS',
      'An invoice with verified payments cannot be voided. Issue a credit note instead.',
    )
  }

  const saved = await prisma.$transaction(async (tx) => {
    const updated = await tx.subscriptionInvoice.update({
      where: { id: invoice.id },
      data: { status: 'VOID' },
      include: invoiceInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: invoice.shopId,
        action: 'billing.invoice_voided',
        entity: 'subscription_invoice',
        entityId: invoice.id,
        metadata: { number: invoice.number, totalPaise: invoice.totalPaise },
        ip,
      },
    })

    return updated
  })

  return serializeInvoice(saved)
}

export async function listInvoicePayments({
  shopId = '',
  status = '',
  page = 1,
  limit = 20,
} = {}) {
  const where = {
    ...(status ? { status } : {}),
    ...(shopId ? { invoice: { shopId } } : {}),
  }

  const [payments, total] = await Promise.all([
    prisma.invoicePayment.findMany({
      where,
      include: {
        invoice: {
          select: {
            id: true,
            number: true,
            totalPaise: true,
            status: true,
            shop: { select: { id: true, name: true, slug: true } },
          },
        },
        verifiedBy: { select: { id: true, name: true } },
        recordedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.invoicePayment.count({ where }),
  ])

  return {
    payments: payments.map((payment) => ({
      ...serializeInvoicePayment(payment),
      invoice: payment.invoice,
    })),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  }
}

export async function listCommissionEntries({
  shopId = '',
  status = '',
  type = '',
  q = '',
  from = '',
  to = '',
  page = 1,
  limit = 25,
} = {}) {
  const where = {
    ...(shopId ? { shopId } : {}),
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
    ...(from || to
      ? {
          earnedAt: {
            ...(from ? { gte: parseDate(from, 'from') } : {}),
            ...(to ? { lte: new Date(parseDate(to, 'to').getTime() + DAY_MS - 1) } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { orderCode: { contains: q, mode: 'insensitive' } },
            { shop: { name: { contains: q, mode: 'insensitive' } } },
            { shop: { slug: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }

  const [entries, total, pendingTotals] = await Promise.all([
    prisma.commissionEntry.findMany({
      where,
      include: commissionInclude,
      orderBy: { earnedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.commissionEntry.count({ where }),
    prisma.commissionEntry.groupBy({
      by: ['status'],
      where: shopId ? { shopId } : {},
      _sum: { amountPaise: true },
    }),
  ])

  const pending = pendingTotals.find((row) => row.status === 'PENDING')?._sum.amountPaise ?? 0
  const collected = pendingTotals.find((row) => row.status === 'COLLECTED')?._sum.amountPaise ?? 0

  return {
    entries: entries.map(serializeCommissionEntry),
    summary: {
      pendingPaise: pending,
      collectedPaise: collected,
      outstandingPaise: pending,
    },
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  }
}

export async function reverseCommissionEntry(entryId, body, { actorUserId, ip }) {
  const entry = await prisma.commissionEntry.findUnique({
    where: { id: entryId },
    include: { order: true },
  })
  if (!entry) throw ApiError.notFound('COMMISSION_NOT_FOUND', 'That commission entry does not exist.')
  if (entry.type === 'REVERSAL') {
    throw ApiError.badRequest('COMMISSION_ALREADY_REVERSAL', 'A reversal cannot be reversed.')
  }
  if (!entry.orderId) {
    throw ApiError.badRequest(
      'COMMISSION_ORDER_MISSING',
      'This entry is not linked to an order and cannot be reversed.',
    )
  }

  const existing = await prisma.commissionEntry.findUnique({
    where: { reversesEntryId: entry.id },
  })
  if (existing) {
    throw ApiError.conflict('COMMISSION_ALREADY_REVERSED', 'This charge has already been reversed.')
  }

  const order = entry.order ?? {
    id: entry.orderId,
    shopId: entry.shopId,
    code: entry.orderCode,
  }
  const reversal = await prisma.$transaction((tx) =>
    reverseOrderCommission(tx, order, {
      actorUserId,
      reason: body.reason || 'Manual platform adjustment',
      ip,
    }),
  )

  const saved = await prisma.commissionEntry.findUnique({
    where: { id: reversal.id },
    include: commissionInclude,
  })
  return serializeCommissionEntry(saved)
}

export async function createCommissionSettlement(body, { actorUserId, ip }) {
  const shop = await prisma.shop.findUnique({
    where: { id: body.shopId },
    select: { id: true, name: true, slug: true },
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')

  const periodStart = parseDate(body.periodStart, 'periodStart')
  const periodEnd = parseDate(body.periodEnd, 'periodEnd')
  if (periodEnd <= periodStart) {
    throw ApiError.badRequest('SETTLEMENT_PERIOD_INVALID', 'The period end must be after its start.')
  }

  const entries = await prisma.commissionEntry.findMany({
    where: {
      shopId: shop.id,
      status: 'PENDING',
      earnedAt: { gte: periodStart, lte: new Date(periodEnd.getTime() + DAY_MS - 1) },
    },
  })
  if (entries.length === 0) {
    throw ApiError.badRequest(
      'NOTHING_TO_SETTLE',
      'There is no pending commission for that bakery in this period.',
    )
  }

  const totals = settlementTotals(entries)
  const settledAt = new Date()

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const number = await nextDocumentNumber({
      model: prisma.settlement,
      date: settledAt,
      formatter: settlementNumberFor,
    })

    try {
      const settlement = await prisma.$transaction(async (tx) => {
        const created = await tx.settlement.create({
          data: {
            number,
            shopId: shop.id,
            periodStart,
            periodEnd,
            status: 'SETTLED',
            amountPaise: totals.amountPaise,
            entryCount: totals.entryCount,
            method: body.method ?? 'BANK_TRANSFER',
            reference: body.reference || null,
            notes: body.notes || null,
            settledAt,
            createdByUserId: actorUserId,
          },
          include: settlementInclude,
        })

        await tx.commissionEntry.updateMany({
          where: { id: { in: entries.map((entry) => entry.id) } },
          data: { status: 'COLLECTED', collectedAt: settledAt, settlementId: created.id },
        })

        await tx.auditLog.create({
          data: {
            actorUserId,
            shopId: shop.id,
            action: 'billing.settlement_created',
            entity: 'settlement',
            entityId: created.id,
            metadata: {
              number: created.number,
              amountPaise: created.amountPaise,
              entryCount: created.entryCount,
              periodStart,
              periodEnd,
            },
            ip,
          },
        })

        return created
      })

      return serializeSettlement(settlement)
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        attempt < 2
      if (!retryable) throw error
    }
  }

  throw ApiError.conflict('SETTLEMENT_NUMBER_BUSY', 'Another settlement was recorded. Please try again.')
}

export async function listSettlements({ shopId = '', page = 1, limit = 20 } = {}) {
  const where = shopId ? { shopId } : {}
  const [settlements, total] = await Promise.all([
    prisma.settlement.findMany({
      where,
      include: settlementInclude,
      orderBy: { settledAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.settlement.count({ where }),
  ])

  return {
    settlements: settlements.map(serializeSettlement),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  }
}

function monthKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthSeries(from, to) {
  const buckets = []
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1))
  const end = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1))
  while (cursor <= end && buckets.length < 36) {
    buckets.push({ month: monthKey(cursor), invoicePaise: 0, collectedPaise: 0, commissionPaise: 0 })
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  }
  return buckets
}

/**
 * Platform revenue is reported from three append-only sources: invoices issued
 * in the range, verified invoice payments received in the range, and commission
 * rows earned in the range. Outstanding figures are a live balance, so they do
 * not shrink when the report window moves.
 */
export async function platformRevenue({ from, to }) {
  const now = new Date()
  const rangeTo = to ? parseDate(to, 'to') : now
  const rangeFrom = from
    ? parseDate(from, 'from')
    : new Date(Date.UTC(rangeTo.getUTCFullYear(), rangeTo.getUTCMonth() - 5, 1))
  const inclusiveTo = new Date(rangeTo.getTime() + DAY_MS - 1)

  const [invoices, commissionEntries, settlements, pendingCommission, shops] = await Promise.all([
    prisma.subscriptionInvoice.findMany({
      where: { issuedAt: { gte: rangeFrom, lte: inclusiveTo }, status: { not: 'VOID' } },
      select: {
        shopId: true,
        totalPaise: true,
        paidPaise: true,
        status: true,
        issuedAt: true,
      },
    }),
    prisma.commissionEntry.findMany({
      where: { earnedAt: { gte: rangeFrom, lte: inclusiveTo } },
      select: {
        shopId: true,
        type: true,
        status: true,
        amountPaise: true,
        earnedAt: true,
      },
    }),
    prisma.settlement.findMany({
      where: { settledAt: { gte: rangeFrom, lte: inclusiveTo } },
      select: { shopId: true, amountPaise: true, entryCount: true, settledAt: true },
    }),
    prisma.commissionEntry.groupBy({
      by: ['shopId'],
      where: { status: 'PENDING' },
      _sum: { amountPaise: true },
    }),
    prisma.shop.findMany({ select: { id: true, name: true, slug: true } }),
  ])

  const shopNames = new Map(shops.map((shop) => [shop.id, shop]))
  const perShop = new Map()

  function shopRow(shopId) {
    if (!perShop.has(shopId)) {
      perShop.set(shopId, {
        shop: shopNames.get(shopId) ?? { id: shopId, name: 'Unknown bakery', slug: '' },
        invoicedPaise: 0,
        invoiceCollectedPaise: 0,
        invoiceOutstandingPaise: 0,
        commissionEarnedPaise: 0,
        commissionReversedPaise: 0,
        commissionCollectedPaise: 0,
        commissionOutstandingPaise: 0,
        settledPaise: 0,
      })
    }
    return perShop.get(shopId)
  }

  const series = monthSeries(rangeFrom, rangeTo)
  const seriesByMonth = new Map(series.map((bucket) => [bucket.month, bucket]))

  let invoicedPaise = 0
  let invoiceCollectedPaise = 0
  let invoiceOutstandingPaise = 0

  for (const invoice of invoices) {
    const row = shopRow(invoice.shopId)
    row.invoicedPaise += invoice.totalPaise
    row.invoiceCollectedPaise += invoice.paidPaise
    row.invoiceOutstandingPaise += Math.max(0, invoice.totalPaise - invoice.paidPaise)
    invoicedPaise += invoice.totalPaise
    invoiceCollectedPaise += invoice.paidPaise
    invoiceOutstandingPaise += Math.max(0, invoice.totalPaise - invoice.paidPaise)

    const bucket = seriesByMonth.get(monthKey(invoice.issuedAt))
    if (bucket) {
      bucket.invoicePaise += invoice.totalPaise
      bucket.collectedPaise += invoice.paidPaise
    }
  }

  const commission = commissionLedgerTotals(commissionEntries)
  for (const entry of commissionEntries) {
    const row = shopRow(entry.shopId)
    if (entry.type === 'REVERSAL') {
      row.commissionReversedPaise += entry.amountPaise
    } else {
      row.commissionEarnedPaise += entry.amountPaise
    }
    const bucket = seriesByMonth.get(monthKey(entry.earnedAt))
    if (bucket) bucket.commissionPaise += entry.amountPaise
  }

  let settledPaise = 0
  for (const settlement of settlements) {
    const row = shopRow(settlement.shopId)
    row.settledPaise += settlement.amountPaise
    settledPaise += settlement.amountPaise
  }

  let commissionOutstandingPaise = 0
  for (const row of perShop.values()) {
    const pending = pendingCommission.find((entry) => entry.shopId === row.shop.id)
    row.commissionOutstandingPaise = pending?._sum.amountPaise ?? 0
    commissionOutstandingPaise += row.commissionOutstandingPaise
  }

  const rows = [...perShop.values()]
    .map((row) => ({
      ...row,
      commissionCollectedPaise: row.settledPaise,
      totalRevenuePaise: row.invoiceCollectedPaise + row.settledPaise,
    }))
    .sort((a, b) => b.totalRevenuePaise - a.totalRevenuePaise)

  return {
    range: { from: rangeFrom, to: rangeTo },
    totals: {
      invoicedPaise,
      invoiceCollectedPaise,
      invoiceOutstandingPaise,
      commissionEarnedPaise: commission.chargedPaise,
      commissionReversedPaise: commission.reversedPaise,
      commissionNetEarnedPaise: commission.chargedPaise + commission.reversedPaise,
      commissionOutstandingPaise,
      settledPaise,
      totalRevenuePaise: invoiceCollectedPaise + settledPaise,
      settledCount: settlements.length,
    },
    shops: rows,
    series,
  }
}

export async function shopBillingDetail(shopId) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { id: true, slug: true, name: true, commissionBps: true },
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')

  const [context, invoices, entries, settlements, pending, collected, payments] =
    await Promise.all([
      commissionContextFor(prisma, shop.id),
      prisma.subscriptionInvoice.findMany({
        where: { shopId: shop.id },
        include: invoiceInclude,
        orderBy: { issuedAt: 'desc' },
        take: 10,
      }),
      prisma.commissionEntry.findMany({
        where: { shopId: shop.id },
        include: commissionInclude,
        orderBy: { earnedAt: 'desc' },
        take: 10,
      }),
      prisma.settlement.findMany({
        where: { shopId: shop.id },
        include: settlementInclude,
        orderBy: { settledAt: 'desc' },
        take: 10,
      }),
      prisma.commissionEntry.aggregate({
        where: { shopId: shop.id, status: 'PENDING' },
        _sum: { amountPaise: true },
      }),
      prisma.commissionEntry.aggregate({
        where: { shopId: shop.id, status: 'COLLECTED' },
        _sum: { amountPaise: true },
      }),
      prisma.invoicePayment.findMany({
        where: { invoice: { shopId: shop.id } },
        include: {
          invoice: { select: { id: true, number: true } },
          verifiedBy: { select: { id: true, name: true } },
          recordedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ])

  return {
    shop: { ...shop, commissionRate: context },
    invoices: invoices.map(serializeInvoice),
    commissionEntries: entries.map(serializeCommissionEntry),
    settlements: settlements.map(serializeSettlement),
    paymentHistory: payments.map((payment) => ({
      ...serializeInvoicePayment(payment),
      invoice: payment.invoice,
    })),
    summary: {
      pendingCommissionPaise: pending._sum.amountPaise ?? 0,
      collectedCommissionPaise: collected._sum.amountPaise ?? 0,
      openInvoicePaise: invoices
        .filter((invoice) => invoice.status === 'OPEN')
        .reduce((total, invoice) => total + invoiceOutstandingPaise(invoice), 0),
    },
  }
}
