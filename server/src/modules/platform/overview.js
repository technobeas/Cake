import { prisma } from '../../db/prisma.js'
import {
  DAY_MS,
  LIVE_SUBSCRIPTION_STATUSES,
  invoiceBalances,
  monthlyRecurring,
  shopStatusCounts,
} from '../../lib/platformMetrics.js'
import { SHOP_STATUSES } from './service.js'
import { platformRevenue } from './billing.js'

const ACTIVE_MONTH_DAYS = 30

function monthStart(now) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

function fullMonthsAgo(now, months) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1))
}

/**
 * One read for the platform landing page. Every figure comes from the same
 * append-only sources billing uses, so the dashboard can never disagree with the
 * invoice list or the commission ledger:
 *
 * - MRR/ARR resolve from the newest live subscription per shop, and trials are
 *   shown as pipeline rather than revenue.
 * - Collections count verified invoice payments only.
 * - Dues are the live outstanding balance of open invoices.
 * - Commission is net of reversals, with pending and collected split by ledger
 *   status rather than recalculated from orders.
 */
export async function platformOverview() {
  const now = new Date()
  const rangeEnd = now
  const rangeStart = fullMonthsAgo(now, 5)
  const recentCutoff = new Date(now.getTime() - ACTIVE_MONTH_DAYS * DAY_MS)
  const renewalHorizon = new Date(now.getTime() + 7 * DAY_MS)
  const thisMonth = monthStart(now)

  const [
    statusRows,
    newThisMonth,
    customDomains,
    pendingDomains,
    subscriptions,
    endingSoon,
    orderTotal,
    orderRecent,
    orderValue,
    commissionCharged,
    commissionReversed,
    commissionCollected,
    commissionPending,
    openInvoices,
    paymentCollected,
    paymentThisMonth,
    recentActivity,
    revenue,
  ] = await Promise.all([
    prisma.shop.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.shop.count({ where: { createdAt: { gte: thisMonth } } }),
    prisma.shop.count({ where: { customDomain: { not: null } } }),
    prisma.shop.count({
      where: { customDomain: { not: null }, customDomainVerifiedAt: null },
    }),
    prisma.subscription.findMany({
      where: {
        status: { in: LIVE_SUBSCRIPTION_STATUSES },
        shop: { status: { not: 'CANCELLED' } },
      },
      select: {
        shopId: true,
        status: true,
        createdAt: true,
        plan: { select: { code: true, name: true, priceMonthlyPaise: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.subscription.findMany({
      where: {
        status: { in: LIVE_SUBSCRIPTION_STATUSES },
        currentPeriodEnd: { gte: now, lte: renewalHorizon },
        shop: { status: { not: 'CANCELLED' } },
      },
      select: {
        id: true,
        status: true,
        currentPeriodEnd: true,
        shop: { select: { id: true, name: true, slug: true } },
        plan: { select: { name: true } },
      },
      orderBy: { currentPeriodEnd: 'asc' },
      take: 6,
    }),
    prisma.order.count(),
    prisma.order.count({ where: { placedAt: { gte: recentCutoff } } }),
    prisma.order.aggregate({
      _sum: { totalPaise: true },
      where: { status: { notIn: ['CANCELLED', 'REFUNDED'] } },
    }),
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
    prisma.subscriptionInvoice.findMany({
      where: { status: 'OPEN' },
      select: {
        id: true,
        number: true,
        totalPaise: true,
        paidPaise: true,
        status: true,
        dueDate: true,
        shop: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.invoicePayment.aggregate({
      _sum: { amountPaise: true },
      where: { status: 'VERIFIED' },
    }),
    prisma.invoicePayment.aggregate({
      _sum: { amountPaise: true },
      where: { status: 'VERIFIED', verifiedAt: { gte: thisMonth } },
    }),
    prisma.auditLog.findMany({
      where: {
        OR: [
          { action: { startsWith: 'shop.' } },
          { action: { startsWith: 'platform_user.' } },
          { action: { startsWith: 'plan.' } },
          { action: { startsWith: 'billing.' } },
          { action: { startsWith: 'backup.' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        metadata: true,
        createdAt: true,
        actor: { select: { name: true } },
        shop: { select: { name: true, slug: true } },
      },
    }),
    platformRevenue({ from: rangeStart, to: rangeEnd }),
  ])

  const byStatus = shopStatusCounts(statusRows, SHOP_STATUSES)
  const totalShops = Object.values(byStatus).reduce((total, count) => total + count, 0)
  const recurring = monthlyRecurring(subscriptions)
  const balances = invoiceBalances(openInvoices, now)
  const commissionChargedPaise = commissionCharged._sum.amountPaise ?? 0
  const commissionReversedPaise = commissionReversed._sum.amountPaise ?? 0
  const commissionCollectedPaise = commissionCollected._sum.amountPaise ?? 0
  const subscriptionCollectedPaise = paymentCollected._sum.amountPaise ?? 0

  const overdueInvoices = openInvoices
    .map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      shop: invoice.shop,
      dueDate: invoice.dueDate,
      outstandingPaise: Math.max(0, invoice.totalPaise - invoice.paidPaise),
    }))
    .filter((invoice) => invoice.outstandingPaise > 0 && new Date(invoice.dueDate) < now)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
    .slice(0, 6)

  return {
    generatedAt: now,
    range: { from: rangeStart, to: rangeEnd },
    shops: {
      total: totalShops,
      byStatus,
      active: byStatus.ACTIVE,
      trial: byStatus.TRIAL,
      suspended: byStatus.SUSPENDED,
      expired: byStatus.EXPIRED,
      cancelled: byStatus.CANCELLED,
      newThisMonth,
      customDomains,
      pendingDomains,
    },
    revenue: {
      mrrPaise: recurring.mrrPaise,
      arrPaise: recurring.arrPaise,
      trialMrrPaise: recurring.trialMrrPaise,
      payingShops: recurring.payingShops,
      trialShops: recurring.trialShops,
      liveShops: recurring.liveShops,
      subscriptionCollectedPaise,
      subscriptionCollectedThisMonthPaise: paymentThisMonth._sum.amountPaise ?? 0,
      outstandingDuesPaise: balances.outstandingPaise,
      overdueDuesPaise: balances.overduePaise,
      overdueInvoiceCount: balances.overdueCount,
      commissionChargedPaise,
      commissionReversedPaise,
      commissionNetPaise: commissionChargedPaise + commissionReversedPaise,
      commissionCollectedPaise,
      commissionPendingPaise: commissionPending._sum.amountPaise ?? 0,
      totalCollectedPaise: subscriptionCollectedPaise + commissionCollectedPaise,
    },
    orders: {
      total: orderTotal,
      last30Days: orderRecent,
      gmvPaise: orderValue._sum.totalPaise ?? 0,
    },
    plans: recurring.byPlan,
    series: revenue.series,
    attention: {
      overdueInvoices,
      endingSoon: endingSoon.map((subscription) => ({
        id: subscription.id,
        status: subscription.status,
        currentPeriodEnd: subscription.currentPeriodEnd,
        planName: subscription.plan?.name ?? null,
        shop: subscription.shop,
      })),
    },
    recentActivity,
  }
}
