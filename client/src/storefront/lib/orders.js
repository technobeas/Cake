import { readJSON, writeJSON } from '../../design-system/utilities/storage'
import { makeOrderCode, makePaymentRef } from '../../design-system/utilities/id'

const ORDERS_KEY = 'atelier.orders.v1'

export function getOrders() {
  const stored = readJSON(ORDERS_KEY, [])
  return Array.isArray(stored) ? stored : []
}

function writeOrders(orders) {
  writeJSON(ORDERS_KEY, orders)
}

export function saveOrder(order) {
  const orders = getOrders()
  writeOrders([order, ...orders.filter((candidate) => candidate.code !== order.code)])
}

export function findOrder(code) {
  const normalized = String(code ?? '').trim().toUpperCase()
  if (!normalized) return null
  const stored = getOrders().find((order) => order.code.toUpperCase() === normalized)
  return stored ?? null
}

export function createOrder({
  items,
  totals,
  customer,
  fulfilment,
  pickup,
  delivery,
  paymentChoice,
  paymentMethod = 'UPI',
  proofName,
  utr,
  notes,
  coupon,
}) {
  const now = new Date().toISOString()
  const code = makeOrderCode()
  const paymentReference = makePaymentRef()
  const kind = paymentChoice === 'full' ? 'full' : 'advance'

  const order = {
    code,
    createdAt: now,
    updatedAt: now,
    status: 'PAYMENT_REVIEW',
    paymentStatus: 'PENDING',
    items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    deliveryFee: totals.deliveryFee,
    total: totals.total,
    advance: totals.advance,
    paidAmount: 0,
    balance: totals.total,
    payments: [
      {
        id: paymentReference,
        kind,
        amount: totals.payableNow,
        status: 'AWAITING_VERIFICATION',
        method: paymentMethod,
        proofName: proofName || null,
        utr: utr || null,
        submittedAt: now,
      },
    ],
    fulfilment,
    pickup: fulfilment === 'pickup' ? pickup : null,
    delivery: fulfilment === 'delivery' ? delivery : null,
    customer,
    coupon: coupon ?? null,
    notes: notes ?? '',
    timeline: [{ status: 'PAYMENT_REVIEW', at: now }],
  }

  saveOrder(order)
  return order
}

export function submitBalancePayment(code, { amount, proofName, utr }) {
  const orders = getOrders()
  const normalized = String(code ?? '').trim().toUpperCase()
  const existing = orders.find((order) => order.code.toUpperCase() === normalized)
  if (!existing) return null

  const hasPendingBalance = existing.payments?.some(
    (payment) => payment.kind === 'balance' && payment.status === 'AWAITING_VERIFICATION',
  )
  if (hasPendingBalance) return existing

  const now = new Date().toISOString()
  const updated = {
    ...existing,
    updatedAt: now,
    payments: [
      ...(existing.payments ?? []),
      {
        id: makePaymentRef(),
        kind: 'balance',
        amount,
        status: 'AWAITING_VERIFICATION',
        method: 'UPI',
        proofName: proofName || null,
        utr: utr || null,
        submittedAt: now,
      },
    ],
  }

  writeOrders(orders.map((order) => (order.code === existing.code ? updated : order)))
  return updated
}
