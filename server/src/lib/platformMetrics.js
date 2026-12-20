/**
 * Platform dashboard maths, kept free of Prisma so the rules can be tested
 * without a database. MRR counts paying subscriptions only; a trial is pipeline,
 * reported separately so nobody mistakes a free month for revenue.
 */

export const LIVE_SUBSCRIPTION_STATUSES = ['TRIALING', 'ACTIVE', 'PAST_DUE']
export const PAYING_SUBSCRIPTION_STATUSES = ['ACTIVE', 'PAST_DUE']

export const DAY_MS = 86_400_000

/**
 * A shop can collect subscription history (upgrades, renewals, cancellations),
 * but only its newest live row describes what it pays today. Older rows are
 * ignored so a re-subscribed bakery is never counted twice.
 */
export function latestSubscriptionPerShop(subscriptions) {
  const newest = new Map()
  for (const subscription of subscriptions ?? []) {
    const current = newest.get(subscription.shopId)
    if (!current || new Date(subscription.createdAt) > new Date(current.createdAt)) {
      newest.set(subscription.shopId, subscription)
    }
  }
  return [...newest.values()]
}

export function monthlyRecurring(subscriptions) {
  const latest = latestSubscriptionPerShop(subscriptions)
  const byPlan = new Map()
  let mrrPaise = 0
  let trialMrrPaise = 0
  let payingShops = 0
  let trialShops = 0

  for (const subscription of latest) {
    const price = Math.max(0, Number(subscription.plan?.priceMonthlyPaise) || 0)
    const paying = PAYING_SUBSCRIPTION_STATUSES.includes(subscription.status)
    const code = subscription.plan?.code ?? 'unknown'

    if (!byPlan.has(code)) {
      byPlan.set(code, {
        code,
        name: subscription.plan?.name ?? code,
        shops: 0,
        mrrPaise: 0,
        trialMrrPaise: 0,
      })
    }
    const row = byPlan.get(code)
    row.shops += 1

    if (paying) {
      mrrPaise += price
      payingShops += 1
      row.mrrPaise += price
    } else {
      trialMrrPaise += price
      trialShops += 1
      row.trialMrrPaise += price
    }
  }

  return {
    mrrPaise,
    arrPaise: mrrPaise * 12,
    trialMrrPaise,
    payingShops,
    trialShops,
    liveShops: latest.length,
    byPlan: [...byPlan.values()].sort((a, b) => b.mrrPaise + b.trialMrrPaise - (a.mrrPaise + a.trialMrrPaise)),
  }
}

/**
 * Dues are a live balance, not a range figure: an open invoice counts until it
 * is paid or voided, and becomes overdue once its due date has passed. Paid and
 * voided invoices never contribute, and a payment over the total cannot create a
 * negative balance.
 */
export function invoiceBalances(invoices, now = new Date()) {
  let outstandingPaise = 0
  let overduePaise = 0
  let overdueCount = 0

  for (const invoice of invoices ?? []) {
    if (invoice.status !== 'OPEN') continue
    const outstanding = Math.max(
      0,
      (Number(invoice.totalPaise) || 0) - (Number(invoice.paidPaise) || 0),
    )
    if (outstanding <= 0) continue

    outstandingPaise += outstanding
    if (invoice.dueDate && new Date(invoice.dueDate) < now) {
      overduePaise += outstanding
      overdueCount += 1
    }
  }

  return { outstandingPaise, overduePaise, overdueCount }
}

export function shopStatusCounts(rows, statuses) {
  const counts = Object.fromEntries(statuses.map((status) => [status, 0]))
  for (const row of rows ?? []) {
    counts[row.status] = row._count?._all ?? row.count ?? 0
  }
  return counts
}
