import { readJSON, writeJSON } from '../../design-system/utilities/storage'
import { makeOrderCode, makePaymentRef } from '../../design-system/utilities/id'
import { addDays, startOfDay, toISODate } from '../../design-system/utilities/dates'
import { buildCartItem } from './pricing'
import { getProductBySlug } from '../data/products'
import { getPickupWindow } from '../data/pickup'

const ORDERS_KEY = 'atelier.orders.v1'

export const DEMO_ORDER_CODE = 'ATL-2411-0142'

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
  if (stored) return stored
  if (normalized === DEMO_ORDER_CODE) return getDemoOrder()
  return null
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
    isDemo: false,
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

function nextOpenDay(date) {
  let candidate = date
  while (candidate.getDay() === 1) candidate = addDays(candidate, 1)
  return candidate
}

export function getDemoOrder() {
  const product = getProductBySlug('chocolate-truffle')
  if (!product) return null

  const item = buildCartItem(
    product,
    {
      sizeId: '1kg',
      eggId: 'eggless',
      flavourId: 'chocolate',
      addOnIds: ['extra-chocolate', 'premium-decoration'],
      message: 'Happy Birthday, Rahul',
      notes: 'Please pack the candles separately.',
    },
    1,
  )

  const created = addDays(startOfDay(new Date()), -2)
  created.setHours(16, 20, 0, 0)
  const pickupDate = nextOpenDay(addDays(startOfDay(new Date()), 2))
  const slot = getPickupWindow('evening')
  const total = item.unitPrice
  const paid = Math.round((total * 30) / 100)
  const submittedAt = created.toISOString()

  return {
    code: DEMO_ORDER_CODE,
    createdAt: submittedAt,
    updatedAt: new Date().toISOString(),
    status: 'PREPARING',
    paymentStatus: 'PARTIALLY_PAID',
    items: [item],
    subtotal: total,
    discount: 0,
    deliveryFee: 0,
    total,
    advance: paid,
    paidAmount: paid,
    balance: total - paid,
    payments: [
      {
        id: 'PAY-DEMO-8F2',
        kind: 'advance',
        amount: paid,
        status: 'APPROVED',
        method: 'UPI',
        proofName: 'phonepe-advance.png',
        submittedAt,
        reviewedAt: addDays(created, 0).toISOString(),
      },
    ],
    fulfilment: 'pickup',
    pickup: {
      iso: toISODate(pickupDate),
      windowId: slot?.id ?? 'evening',
      label: slot?.label ?? '16:00 – 18:00',
      instructions: 'Please call on arrival — the studio door is on the lane side.',
    },
    delivery: null,
    customer: {
      name: 'Rahul Deshmukh',
      phone: '9822011456',
      email: 'rahul@example.com',
      notes: '',
    },
    coupon: null,
    notes: 'Please pack the candles separately.',
    timeline: [
      { status: 'PAYMENT_REVIEW', at: submittedAt },
      { status: 'CONFIRMED', at: addDays(created, 0.2).toISOString() },
      { status: 'PREPARING', at: addDays(created, 1).toISOString() },
    ],
    isDemo: true,
  }
}
