import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, dateToISO, isoToDate, todayISO } from '../../lib/dates.js'
import { leadDaysForHours, orderPreparationHours } from '../../lib/preparation.js'
import { holidayDateSet, isWorkingDay, shopAcceptsFulfilment } from '../../lib/shopSchedule.js'
import { emitKitchenUpdate } from '../../lib/realtime.js'
import {
  assertPickupCapacity,
  createPickupReservation,
} from '../pickup/service.js'
import {
  assertDeliveryCapacity,
  createDeliveryReservation,
  deliveryEtaLabel,
  deliverySummary,
  findDeliveryZone,
} from '../delivery/service.js'

const OPEN_REQUEST_STATUSES = [
  'PAYMENT_REVIEW',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'AWAITING_BALANCE',
  'ON_HOLD',
]

const requestInclude = {
  order: {
    select: {
      id: true,
      code: true,
      status: true,
      fulfilment: true,
      customerName: true,
      customerPhone: true,
      pickupDate: true,
      deliveryDate: true,
      totalPaise: true,
      paidPaise: true,
    },
  },
}

export function serializeRescheduleRequest(request) {
  if (!request) return null
  return {
    id: request.id,
    status: request.status,
    requestedFulfilment: request.requestedFulfilment,
    requestedDate: dateToISO(request.requestedDate),
    requestedWindowId: request.requestedWindowId,
    requestedWindowLabel: request.requestedWindowLabel,
    requestedAddress: request.requestedAddress ?? null,
    note: request.note,
    adminNote: request.adminNote,
    createdAt: request.createdAt,
    reviewedAt: request.reviewedAt,
    order: request.order
      ? {
          id: request.order.id,
          code: request.order.code,
          status: request.order.status,
          fulfilment: request.order.fulfilment,
          customerName: request.order.customerName,
          customerPhone: request.order.customerPhone,
          currentDate: dateToISO(
            request.order.fulfilment === 'DELIVERY'
              ? request.order.deliveryDate
              : request.order.pickupDate,
          ),
          totalPaise: request.order.totalPaise,
          paidPaise: request.order.paidPaise,
          balancePaise: Math.max(0, request.order.totalPaise - request.order.paidPaise),
        }
      : null,
  }
}

async function loadScheduleWindow(client, shop, windowId) {
  const window = await client.pickupWindow.findFirst({
    where: { id: windowId, shopId: shop.id },
  })
  if (!window) {
    throw ApiError.badRequest('ORDER_WINDOW_NOT_FOUND', 'That time window no longer exists.')
  }
  return window
}

async function assertBookableDate(client, shop, dateISO, windowId, leadDays = shop.preparationLeadDays) {
  const date = isoToDate(dateISO)
  if (!date) throw ApiError.badRequest('INVALID_RESCHEDULE_DATE', 'Choose a valid date.')
  const today = todayISO(shop.timezone)
  const earliest = addDaysISO(today, leadDays)
  const latest = addDaysISO(today, shop.maxAdvanceDays)
  if (dateISO < earliest) {
    throw ApiError.badRequest(
      'RESCHEDULE_TOO_SOON',
      `Orders need at least ${leadDays} day(s) of preparation time.`,
      { suggestions: [`Choose ${earliest} or later.`, 'Keep the current date if the kitchen cannot bring it forward.'] },
    )
  }
  if (dateISO > latest) {
    throw ApiError.badRequest(
      'RESCHEDULE_TOO_FAR',
      `You can book at most ${shop.maxAdvanceDays} days ahead.`,
      { suggestions: [`Choose ${latest} or earlier.`] },
    )
  }
  const holidays = await holidayDateSet(shop.id, dateISO, dateISO, client)
  if (!isWorkingDay(shop, dateISO, holidays)) {
    throw ApiError.badRequest('RESCHEDULE_CLOSED_DAY', 'The studio is closed on that date.', {
      suggestions: ['Pick the next working day.', 'Check Hours & holidays in Settings if this should be open.'],
    })
  }
  return loadScheduleWindow(client, shop, windowId)
}

function feeAdjustedTotal(order, deliveryFeePaise) {
  const nextTotal = Math.max(order.paidPaise, order.subtotalPaise - order.discountPaise - (order.loyaltyDiscountPaise ?? 0) + deliveryFeePaise)
  return {
    deliveryFeePaise,
    totalPaise: nextTotal,
    balancePaise: Math.max(0, nextTotal - order.paidPaise),
    paymentStatus:
      order.paidPaise >= nextTotal
        ? 'PAID'
        : order.paidPaise > 0
          ? 'PARTIALLY_PAID'
          : order.paymentStatus,
  }
}

/**
 * Move an order to another date/window, possibly switching between pickup and
 * delivery. Old reservations are released and a new confirmed reservation is
 * written, so capacity stays accurate.
 */
export async function applyOrderReschedule(client, shop, order, payload, { actorUserId = null } = {}) {
  if (!OPEN_REQUEST_STATUSES.includes(order.status)) {
    throw ApiError.conflict(
      'ORDER_NOT_RESCHEDULABLE',
      'Completed or cancelled orders cannot be rescheduled.',
    )
  }

  const fulfilment = payload.fulfilment ?? order.fulfilment
  if (!shopAcceptsFulfilment(shop, fulfilment)) {
    throw ApiError.badRequest(
      'FULFILMENT_DISABLED',
      fulfilment === 'DELIVERY'
        ? 'This bakery is pickup only right now.'
        : 'This bakery is delivery only right now.',
    )
  }
  const dateISO = payload.date
  let zone = null
  if (fulfilment === 'DELIVERY') {
    if (!payload.address) {
      throw ApiError.badRequest(
        'DELIVERY_ADDRESS_REQUIRED',
        'Add a delivery address before switching to delivery.',
      )
    }
    zone = await findDeliveryZone(shop.id, payload.address.pincode, client)
    if (!zone) {
      throw ApiError.badRequest(
        'DELIVERY_UNAVAILABLE',
        'We do not deliver to that PIN code yet. Pickup is always available.',
        { suggestions: ['Switch this order to pickup.', 'Add the PIN code as a delivery zone first.'] },
      )
    }
  }

  // Use the longest notice from the order's cakes, the shop default and the
  // delivery zone. This stops a 96-hour cake moving to tomorrow.
  const cakeLeadDays = leadDaysForHours(await orderPreparationHours(client, order.id))
  const leadDays =
    fulfilment === 'DELIVERY'
      ? Math.max(shop.preparationLeadDays, zone.preparationLeadDays, cakeLeadDays)
      : Math.max(shop.preparationLeadDays, cakeLeadDays)
  const window = await assertBookableDate(client, shop, dateISO, payload.windowId, leadDays)

  let slot = null
  let deliveryFeePaise = 0
  if (fulfilment === 'DELIVERY') {
    slot = await assertDeliveryCapacity(client, shop, {
      dateISO,
      windowId: window.id,
      lock: true,
      label: 'Delivery',
      excludeOrderId: order.id,
    })
    const summary = deliverySummary(zone, order.subtotalPaise - order.discountPaise)
    if (!summary.meetsMinimum) {
      throw ApiError.badRequest(
        'DELIVERY_MIN_ORDER',
        `Delivery to ${zone.area} starts at ₹${Math.round(zone.minOrderPaise / 100)}.`,
        {
          suggestions: [
            'Add another cake to reach the delivery minimum.',
            'Switch this order to pickup.',
          ],
        },
      )
    }
    deliveryFeePaise = summary.feePaise
  } else {
    slot = await assertPickupCapacity(client, shop, {
      dateISO,
      windowId: window.id,
      lock: true,
      label: 'Pickup',
      excludeOrderId: order.id,
    })
  }

  // Both reservation tables keep at most one row per order, so an existing hold
  // is moved in place and the other channel's row is removed.
  const [existingPickup, existingDelivery] = await Promise.all([
    client.pickupReservation.findUnique({ where: { orderId: order.id } }),
    client.deliveryReservation.findUnique({ where: { orderId: order.id } }),
  ])

  if (fulfilment === 'DELIVERY') {
    if (existingPickup) {
      await client.pickupReservation.delete({ where: { id: existingPickup.id } })
    }
    if (existingDelivery) {
      await client.deliveryReservation.update({
        where: { id: existingDelivery.id },
        data: {
          deliveryDate: slot.date,
          windowId: window.id,
          status: 'CONFIRMED',
          expiresAt: null,
        },
      })
    } else {
      await createDeliveryReservation(client, shop, {
        deliveryDate: slot.date,
        windowId: window.id,
        orderId: order.id,
        status: 'CONFIRMED',
      })
    }
  } else {
    if (existingDelivery) {
      await client.deliveryReservation.delete({ where: { id: existingDelivery.id } })
    }
    if (existingPickup) {
      await client.pickupReservation.update({
        where: { id: existingPickup.id },
        data: {
          pickupDate: slot.date,
          windowId: window.id,
          status: 'CONFIRMED',
          expiresAt: null,
        },
      })
    } else {
      await createPickupReservation(client, shop, {
        pickupDate: slot.date,
        windowId: window.id,
        orderId: order.id,
        status: 'CONFIRMED',
      })
    }
  }

  const totals = feeAdjustedTotal(order, deliveryFeePaise)
  const saved = await client.order.update({
    where: { id: order.id },
    data: {
      fulfilment,
      pickupDate: fulfilment === 'PICKUP' ? slot.date : null,
      // Relation scalars are not part of the checked update input, so the
      // window link is moved through the relation itself.
      pickupWindow:
        fulfilment === 'PICKUP' ? { connect: { id: window.id } } : { disconnect: true },
      pickupInstructions:
        fulfilment === 'PICKUP'
          ? (payload.instructions ?? order.pickupInstructions ?? null)
          : null,
      deliveryDate: fulfilment === 'DELIVERY' ? slot.date : null,
      deliveryWindowRef:
        fulfilment === 'DELIVERY' ? { connect: { id: window.id } } : { disconnect: true },
      deliveryWindow: fulfilment === 'DELIVERY' ? window.label : null,
      deliveryAddress:
        fulfilment === 'DELIVERY'
          ? {
              ...payload.address,
              mapUrl: payload.address?.mapUrl ?? order.deliveryAddress?.mapUrl ?? null,
            }
          : null,
      deliveryEta: fulfilment === 'DELIVERY' ? deliveryEtaLabel(zone.etaMinutes) : null,
      deliveryFeePaise: totals.deliveryFeePaise,
      totalPaise: totals.totalPaise,
      balancePaise: totals.balancePaise,
      paymentStatus: totals.paymentStatus,
    },
  })

  const summary = `${fulfilment === 'DELIVERY' ? 'Delivery' : 'Pickup'} moved to ${dateISO}, ${window.label}.`
  await client.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status: order.status,
      note: payload.note ? `${summary} ${payload.note}` : summary,
    },
  })
  await client.auditLog.create({
    data: {
      actorUserId,
      shopId: shop.id,
      action: 'order.rescheduled',
      entity: 'order',
      entityId: order.id,
      metadata: {
        code: order.code,
        from: order.fulfilment,
        to: fulfilment,
        date: dateISO,
        windowId: window.id,
      },
      ip: null,
    },
  })

  return saved
}

async function loadOrder(shop, code, { customerId = null } = {}) {
  const order = await prisma.order.findFirst({
    where: {
      shopId: shop.id,
      code: String(code).trim().toUpperCase(),
      ...(customerId ? { customerId } : {}),
    },
  })
  if (!order) throw ApiError.notFound('ORDER_NOT_FOUND', 'That order does not exist.')
  return order
}

/** A customer asks the studio to move the order; nothing changes until review. */
export async function requestOrderReschedule(shop, customer, code, payload) {
  const order = await loadOrder(shop, code, { customerId: customer.id })
  return submitRescheduleRequest(shop, order, payload)
}

export async function submitRescheduleRequest(shop, order, payload) {
  if (!OPEN_REQUEST_STATUSES.includes(order.status)) {
    throw ApiError.conflict(
      'ORDER_NOT_RESCHEDULABLE',
      'Completed or cancelled orders cannot be rescheduled.',
    )
  }

  const existing = await prisma.orderRescheduleRequest.findFirst({
    where: { orderId: order.id, status: 'PENDING' },
  })
  if (existing) {
    throw ApiError.conflict(
      'RESCHEDULE_ALREADY_REQUESTED',
      'Your studio is already reviewing a change for this order.',
    )
  }

  const fulfilment = payload.fulfilment ?? order.fulfilment
  if (!shopAcceptsFulfilment(shop, fulfilment)) {
    throw ApiError.badRequest(
      'FULFILMENT_DISABLED',
      fulfilment === 'DELIVERY'
        ? 'This bakery is pickup only right now.'
        : 'This bakery is delivery only right now.',
    )
  }
  let zone = null
  if (fulfilment === 'DELIVERY') {
    if (!payload.address) {
      throw ApiError.badRequest('DELIVERY_ADDRESS_REQUIRED', 'Add a delivery address for delivery.')
    }
    zone = await findDeliveryZone(shop.id, payload.address.pincode)
    if (!zone) {
      throw ApiError.badRequest(
        'DELIVERY_UNAVAILABLE',
        'We do not deliver to that PIN code yet. Pickup is always available.',
        { suggestions: ['Switch this order to pickup.', 'Try a different PIN code.'] },
      )
    }
    const summary = deliverySummary(zone, order.subtotalPaise - order.discountPaise)
    if (!summary.meetsMinimum) {
      throw ApiError.badRequest(
        'DELIVERY_MIN_ORDER',
        `Delivery to ${zone.area} starts at ₹${Math.round(zone.minOrderPaise / 100)}.`,
        { suggestions: ['Switch this order to pickup.', 'Add another cake to the order.'] },
      )
    }
  }

  const cakeLeadDays = leadDaysForHours(await orderPreparationHours(prisma, order.id))
  const leadDays =
    fulfilment === 'DELIVERY'
      ? Math.max(shop.preparationLeadDays, zone.preparationLeadDays, cakeLeadDays)
      : Math.max(shop.preparationLeadDays, cakeLeadDays)
  const window = await assertBookableDate(
    prisma,
    shop,
    payload.date,
    payload.windowId,
    leadDays,
  )

  const created = await prisma.orderRescheduleRequest.create({
    data: {
      shopId: shop.id,
      orderId: order.id,
      requestedFulfilment: fulfilment,
      requestedDate: isoToDate(payload.date),
      requestedWindowId: window.id,
      requestedWindowLabel: window.label,
      requestedAddress: fulfilment === 'DELIVERY' ? payload.address : Prisma.JsonNull,
      note: payload.note ?? null,
    },
    include: requestInclude,
  })

  await prisma.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status: order.status,
      note: `Customer requested ${fulfilment === 'DELIVERY' ? 'delivery' : 'pickup'} on ${payload.date}.`,
    },
  })

  return serializeRescheduleRequest(created)
}

/**
 * Withdrawing only works while the request is still pending: once the studio
 * has approved or declined it, the decision stands and the customer must ask
 * again. Nothing else changes, because a pending request never holds capacity.
 */
export async function cancelRescheduleRequest(shop, order, requestId) {
  const request = await prisma.orderRescheduleRequest.findFirst({
    where: { id: requestId, orderId: order.id, shopId: shop.id },
  })
  if (!request) {
    throw ApiError.notFound('RESCHEDULE_NOT_FOUND', 'That change request does not exist.')
  }
  if (request.status !== 'PENDING') {
    throw ApiError.conflict(
      'RESCHEDULE_ALREADY_REVIEWED',
      'This request has already been reviewed, so it cannot be withdrawn.',
    )
  }

  const cancelled = await prisma.orderRescheduleRequest.update({
    where: { id: request.id },
    data: { status: 'CANCELLED' },
    include: requestInclude,
  })
  await prisma.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status: order.status,
      note: 'Customer withdrew their reschedule request.',
    },
  })
  return serializeRescheduleRequest(cancelled)
}

/** Signed-in customer flow: the order must belong to that customer. */
export async function cancelOrderRescheduleRequest(shop, customer, code, requestId) {
  const order = await loadOrder(shop, code, { customerId: customer.id })
  return cancelRescheduleRequest(shop, order, requestId)
}

export async function listRescheduleRequests(shop, { status = 'PENDING' } = {}) {
  const requests = await prisma.orderRescheduleRequest.findMany({
    where: { shopId: shop.id, ...(status === 'ALL' ? {} : { status }) },
    include: requestInclude,
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: 100,
  })
  return requests.map(serializeRescheduleRequest)
}

/** Admin-side move that takes effect immediately. */
export async function adminRescheduleOrder(shop, code, payload, actorUserId) {
  const order = await loadOrder(shop, code)
  const saved = await prisma.$transaction(
    async (tx) => applyOrderReschedule(tx, shop, order, payload, { actorUserId }),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  )
  emitKitchenUpdate(shop.id, {
    reason: 'order.rescheduled',
    orderCode: saved.code,
    fulfilment: saved.fulfilment,
  })
  return saved
}

export async function reviewRescheduleRequest(shop, requestId, { action, adminNote }, actorUserId) {
  const request = await prisma.orderRescheduleRequest.findFirst({
    where: { id: requestId, shopId: shop.id },
    include: requestInclude,
  })
  if (!request) {
    throw ApiError.notFound('RESCHEDULE_NOT_FOUND', 'That change request does not exist.')
  }
  if (request.status !== 'PENDING') {
    throw ApiError.conflict('RESCHEDULE_ALREADY_REVIEWED', 'This request was already reviewed.')
  }

  if (action === 'REJECT') {
    const rejected = await prisma.orderRescheduleRequest.update({
      where: { id: request.id },
      data: { status: 'REJECTED', adminNote: adminNote ?? null, reviewedAt: new Date() },
      include: requestInclude,
    })
    await prisma.orderStatusHistory.create({
      data: {
        orderId: request.orderId,
        status: request.order.status,
        note: adminNote
          ? `Reschedule request declined: ${adminNote}`
          : 'Reschedule request declined.',
      },
    })
    return serializeRescheduleRequest(rejected)
  }

  const order = await prisma.order.findUnique({ where: { id: request.orderId } })
  if (!order) throw ApiError.notFound('ORDER_NOT_FOUND', 'That order does not exist.')

  return prisma.$transaction(
    async (tx) => {
      await applyOrderReschedule(
        tx,
        shop,
        order,
        {
          fulfilment: request.requestedFulfilment,
          date: dateToISO(request.requestedDate),
          windowId: request.requestedWindowId,
          address: request.requestedAddress ?? undefined,
          note: request.note ?? undefined,
        },
        { actorUserId },
      )
      const approved = await tx.orderRescheduleRequest.update({
        where: { id: request.id },
        data: { status: 'APPROVED', adminNote: adminNote ?? null, reviewedAt: new Date() },
        include: requestInclude,
      })
      return serializeRescheduleRequest(approved)
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  )
}

export async function pendingRescheduleCount(shop) {
  return prisma.orderRescheduleRequest.count({ where: { shopId: shop.id, status: 'PENDING' } })
}
