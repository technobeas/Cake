/**
 * Billing rules shared by the platform console, the commission ledger and the
 * tests. Commission applies to net merchandise only: catalogue subtotal minus
 * discounts and loyalty points. Delivery fees and taxes are never commissioned,
 * and a cancelled or refunded order is reversed rather than recalculated.
 */
export const DEFAULT_COMMISSION_BPS = 500
export const MAX_COMMISSION_BPS = 2000
export const INVOICE_DUE_DAYS = 7

export function commissionBase(order) {
  const subtotal = Number(order?.subtotalPaise) || 0
  const discount = Number(order?.discountPaise) || 0
  const loyalty = Number(order?.loyaltyDiscountPaise) || 0
  return Math.max(0, subtotal - discount - loyalty)
}

/** Basis points (500 = 5%) rounded to the nearest paisa, half away from zero. */
export function commissionAmount(basePaise, rateBps) {
  const base = Number(basePaise)
  const rate = Number(rateBps)
  if (!Number.isFinite(base) || !Number.isFinite(rate) || base <= 0 || rate <= 0) return 0
  return Math.round((base * rate) / 10_000)
}

export function clampCommissionBps(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.max(0, Math.min(MAX_COMMISSION_BPS, Math.trunc(number)))
}

/**
 * A shop-level rate always wins. Otherwise the rate stored on the plan applies,
 * then the platform default. Source is returned so the console can explain which
 * setting is in force.
 */
export function resolveCommissionBps({ shopBps = null, planBps = null } = {}) {
  if (shopBps != null) {
    return { rateBps: clampCommissionBps(shopBps), source: 'shop' }
  }
  if (planBps != null) {
    return { rateBps: clampCommissionBps(planBps), source: 'plan' }
  }
  return { rateBps: DEFAULT_COMMISSION_BPS, source: 'default' }
}

export function invoiceOutstandingPaise(invoice) {
  const total = Number(invoice?.totalPaise) || 0
  const paid = Number(invoice?.paidPaise) || 0
  return Math.max(0, total - paid)
}

export function invoiceStatusFor(totalPaise, paidPaise) {
  return Number(paidPaise) >= Number(totalPaise) ? 'PAID' : 'OPEN'
}

export function invoiceNumberFor(date, sequence) {
  const value = new Date(date)
  const stamp = `${value.getUTCFullYear()}${String(value.getUTCMonth() + 1).padStart(2, '0')}`
  return `INV-${stamp}-${String(sequence).padStart(4, '0')}`
}

export function settlementNumberFor(date, sequence) {
  const value = new Date(date)
  const stamp = `${value.getUTCFullYear()}${String(value.getUTCMonth() + 1).padStart(2, '0')}`
  return `SET-${stamp}-${String(sequence).padStart(4, '0')}`
}

export function defaultDueDate(issuedAt = new Date()) {
  return new Date(new Date(issuedAt).getTime() + INVOICE_DUE_DAYS * 86_400_000)
}

/**
 * One net figure for a settlement: charges and reversals are both kept as
 * signed rows, so a refund can produce a credit settlement instead of editing
 * history.
 */
export function settlementTotals(entries) {
  return (entries ?? []).reduce(
    (totals, entry) => {
      totals.amountPaise += Number(entry.amountPaise) || 0
      totals.entryCount += 1
      return totals
    },
    { amountPaise: 0, entryCount: 0 },
  )
}

export function commissionLedgerTotals(entries) {
  return (entries ?? []).reduce(
    (totals, entry) => {
      const amount = Number(entry.amountPaise) || 0
      if (entry.type === 'REVERSAL') {
        totals.reversedPaise += amount
      } else {
        totals.chargedPaise += amount
      }
      if (entry.status === 'COLLECTED') totals.collectedPaise += amount
      else totals.outstandingPaise += amount
      return totals
    },
    { chargedPaise: 0, reversedPaise: 0, collectedPaise: 0, outstandingPaise: 0 },
  )
}
