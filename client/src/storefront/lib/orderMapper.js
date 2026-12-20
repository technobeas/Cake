import { getProductBySlug } from '../data/products'
import { assetUrl } from './api'

function valuesFor(snapshot, slug) {
  return snapshot.find((group) => group.optionSlug === slug)?.values ?? []
}

function firstValue(snapshot, slug) {
  const value = valuesFor(snapshot, slug)[0]
  return value ? { id: value.id, label: value.label } : null
}

function itemFromApi(item) {
  const snapshot = Array.isArray(item.options) ? item.options : []
  const addOns = snapshot
    .filter((group) => !['size', 'egg', 'flavour', 'flavor'].includes(group.optionSlug))
    .flatMap((group) => group.values ?? [])
    .map((value) => ({ id: value.id, label: value.label, delta: value.priceDeltaPaise ?? 0 }))
  const fallback = getProductBySlug(item.slug)
  const optionGroups = snapshot.map((group) => ({
    optionId: group.optionId,
    optionName: group.optionName,
    optionSlug: group.optionSlug,
    values: (group.values ?? []).map((value) => ({
      id: value.id,
      label: value.label,
      delta: value.priceDeltaPaise ?? 0,
    })),
  }))

  return {
    key: item.id,
    productId: item.productId,
    slug: item.slug,
    name: item.name,
    image: assetUrl(item.imageUrl) || fallback?.images?.[0]?.src || '',
    size: firstValue(snapshot, 'size'),
    egg: firstValue(snapshot, 'egg'),
    flavour: firstValue(snapshot, 'flavour') ?? firstValue(snapshot, 'flavor'),
    addOns,
    options: optionGroups,
    message: item.message ?? '',
    notes: item.notes ?? '',
    unitPrice: item.unitPricePaise,
    quantity: item.quantity,
    lineTotal: item.totalPaise,
  }
}

export function normalizeApiOrder(apiOrder, payment = null, rescheduleRequests = []) {
  const totals = apiOrder.totals ?? {}
  return {
    id: apiOrder.id,
    code: apiOrder.code,
    status: apiOrder.status,
    paymentStatus: apiOrder.paymentStatus,
    fulfilment: String(apiOrder.fulfilment ?? 'PICKUP').toLowerCase(),
    createdAt: apiOrder.placedAt,
    updatedAt: apiOrder.updatedAt,
    customer: apiOrder.customer,
    notes: apiOrder.notes ?? '',
    coupon: apiOrder.coupon,
    items: (apiOrder.items ?? []).map(itemFromApi),
    subtotal: totals.subtotalPaise ?? 0,
    discount: totals.discountPaise ?? 0,
    deliveryFee: totals.deliveryFeePaise ?? 0,
    total: totals.totalPaise ?? 0,
    advance: totals.advancePaise ?? 0,
    paidAmount: totals.paidPaise ?? 0,
    balance: totals.balancePaise ?? 0,
    payments: (apiOrder.payments ?? []).map((entry) => ({
      ...entry,
      kind: String(entry.kind ?? '').toLowerCase(),
      amount: entry.amountPaise,
      method: entry.method === 'UPI' ? 'UPI' : entry.method,
      submittedAt: entry.submittedAt ?? apiOrder.placedAt,
      reviewedAt: entry.reviewedAt,
    })),
    timeline: (apiOrder.statusHistory ?? []).map((entry) => ({
      status: entry.status,
      note: entry.note,
      at: entry.at,
    })),
    pickup: apiOrder.pickup
      ? {
          iso: apiOrder.pickup.date,
          label: apiOrder.pickup.window?.label ?? '',
          instructions: apiOrder.pickup.instructions ?? '',
        }
      : null,
    delivery: apiOrder.delivery,
    rescheduleRequests: (rescheduleRequests ?? []).map((request) => ({
      id: request.id,
      status: request.status,
      fulfilment: String(request.requestedFulfilment ?? 'PICKUP').toLowerCase(),
      date: request.requestedDate,
      window: request.requestedWindowLabel ?? '',
      note: request.note ?? '',
      adminNote: request.adminNote ?? '',
      createdAt: request.createdAt,
      reviewedAt: request.reviewedAt,
    })),
    paymentInstruction: payment,
  }
}
