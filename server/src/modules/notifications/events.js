import { prisma } from '../../db/prisma.js'
import {
  flushPendingPush,
  notifyAdmins,
  notifyAdminsForOrder,
  notifyCustomer,
  notifyLowStock,
} from './service.js'
import { adminNotificationCopy, orderNotificationCopy, orderStatusNotification } from './templates.js'

/**
 * Business events call these helpers after their transaction commits. Each one
 * re-reads the small slice it needs so a stale request payload can never put
 * the wrong amount or status in an inbox.
 */
async function loadOrder(shopId, code) {
  const order = await prisma.order.findFirst({
    where: { shopId, code: String(code).toUpperCase() },
    include: { pickupWindow: true },
  })
  return order
}

export async function notifyOrderPlaced(shop, code) {
  const order = await loadOrder(shop.id, code)
  if (!order) return
  const copy = orderNotificationCopy('ORDER_RECEIVED', order)
  await Promise.all([
    notifyCustomer(prisma, shop, {
      customerId: order.customerId,
      type: 'ORDER_RECEIVED',
      ...copy,
      dedupeKey: `order-received:${order.id}`,
    }),
    notifyAdminsForOrder(prisma, shop, 'NEW_ORDER', order, {
      dedupeKey: `new-order:${order.id}`,
    }),
  ])
  void flushPendingPush(shop.id)
}

export async function notifyPaymentProofSubmitted(shop, code, { reference } = {}) {
  const order = await loadOrder(shop.id, code)
  if (!order) return
  const copy = orderNotificationCopy('PAYMENT_SUBMITTED', order)
  await Promise.all([
    notifyCustomer(prisma, shop, {
      customerId: order.customerId,
      type: 'PAYMENT_SUBMITTED',
      ...copy,
      dedupeKey: `payment-submitted:${order.id}:${reference ?? order.payments?.length ?? 0}`,
    }),
    notifyAdminsForOrder(prisma, shop, 'NEW_PAYMENT_PROOF', order, {
      dedupeKey: `new-payment-proof:${order.id}:${reference ?? 'proof'}`,
    }),
  ])
  void flushPendingPush(shop.id)
}

export async function notifyPaymentApproved(shop, code, paymentId = 'payment') {
  const order = await loadOrder(shop.id, code)
  if (!order) return
  const copy = orderNotificationCopy('PAYMENT_APPROVED', order)
  await notifyCustomer(prisma, shop, {
    customerId: order.customerId,
    type: 'PAYMENT_APPROVED',
    ...copy,
    dedupeKey: `payment-approved:${order.id}:${paymentId}`,
  })
  void flushPendingPush(shop.id)
}

export async function notifyPaymentRejected(shop, code, paymentId = 'payment') {
  const order = await loadOrder(shop.id, code)
  if (!order) return
  const copy = orderNotificationCopy('PAYMENT_REJECTED', order)
  await notifyCustomer(prisma, shop, {
    customerId: order.customerId,
    type: 'PAYMENT_REJECTED',
    ...copy,
    dedupeKey: `payment-rejected:${order.id}:${paymentId}`,
  })
  void flushPendingPush(shop.id)
}

export async function notifyOrderStatusChanged(shop, code, status) {
  const order = await loadOrder(shop.id, code)
  if (!order) return
  const type = orderStatusNotification(status, order.fulfilment)
  if (!type) return
  const copy = orderNotificationCopy(type, order)
  await notifyCustomer(prisma, shop, {
    customerId: order.customerId,
    type,
    ...copy,
    dedupeKey: `order-status:${order.id}:${status}`,
  })
  if (status === 'CANCELLED') {
    await notifyAdminsForOrder(prisma, shop, 'ORDER_CANCELLED', order, {
      dedupeKey: `order-cancelled:${order.id}`,
    })
  }
  void flushPendingPush(shop.id)
}

export async function notifyCustomRequestCreated(shop, request) {
  if (!request?.code) return
  const copy = adminNotificationCopy('NEW_CUSTOM_REQUEST', {
    code: request.code,
    customerName: request.customer?.name,
  })
  await notifyAdmins(prisma, shop, {
    type: 'NEW_CUSTOM_REQUEST',
    ...copy,
    dedupeKey: `custom-request:${request.id ?? request.code}`,
  })
  void flushPendingPush(shop.id)
}

export async function notifyQuotationApproved(shop, request) {
  if (!request?.code) return
  const copy = adminNotificationCopy('QUOTATION_APPROVED', {
    code: request.code,
    customerName: request.customer?.name,
  })
  await notifyAdmins(prisma, shop, {
    type: 'QUOTATION_APPROVED',
    ...copy,
    dedupeKey: `quotation-approved:${request.id ?? request.code}:${request.quotation?.version ?? 'latest'}`
  })
  void flushPendingPush(shop.id)
}

export async function notifyCustomRequestRevision(shop, request) {
  if (!request?.code) return
  const copy = adminNotificationCopy('CUSTOM_REQUEST_REVISION', {
    code: request.code,
    customerName: request.customer?.name,
  })
  await notifyAdmins(prisma, shop, {
    type: 'CUSTOM_REQUEST_REVISION',
    ...copy,
    dedupeKey: `custom-request-revision:${request.id ?? request.code}:${Date.now()}`,
  })
  void flushPendingPush(shop.id)
}

export async function notifyInventoryLevels(shop, ingredientIds = []) {
  const ids = [...new Set(ingredientIds.filter(Boolean))]
  if (ids.length === 0) return
  const ingredients = await prisma.ingredient.findMany({
    where: { shopId: shop.id, id: { in: ids }, isActive: true },
  })
  for (const ingredient of ingredients) {
    await notifyLowStock(shop, ingredient)
  }
}
