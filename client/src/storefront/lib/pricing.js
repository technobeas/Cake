import { brand } from '../data/brand'
import { findCoupon } from '../data/coupons'
import { formatINR } from '../../design-system/utilities/money'

/**
 * Cart totals are recalculated from option IDs and the catalogue, never trusted
 * from a stored display value. In production this same logic runs on the server
 * at checkout so a tampered client cannot change the price.
 */

export function getDefaultSelection(product) {
  const defaultEgg =
    product.eggOptions?.find((option) => option.label.toLowerCase() === 'with egg') ??
    product.eggOptions?.[0]
  return {
    sizeId: product.sizes?.[0]?.id ?? '',
    eggId: defaultEgg?.id ?? '',
    flavourId: product.flavours?.[0]?.id ?? '',
    addOnIds: [],
    message: '',
    notes: '',
  }
}

export function resolveSelection(product, selection) {
  const size = product.sizes?.find((option) => option.id === selection.sizeId) ?? product.sizes?.[0]
  const egg =
    product.eggOptions?.find((option) => option.id === selection.eggId) ??
    product.eggOptions?.[0]
  const flavour =
    product.flavours?.find((option) => option.id === selection.flavourId) ??
    product.flavours?.[0]
  const addOns = (product.addOns ?? []).filter((option) => selection.addOnIds?.includes(option.id))

  return { size, egg, flavour, addOns }
}

export function calculateUnitPrice(product, selection) {
  const { size, egg, flavour, addOns } = resolveSelection(product, selection)
  const addOnTotal = addOns.reduce((sum, addOn) => sum + addOn.delta, 0)
  return product.basePrice + (size?.delta ?? 0) + (egg?.delta ?? 0) + (flavour?.delta ?? 0) + addOnTotal
}

export function makeSelectionKey(product, selection) {
  const addOns = [...(selection.addOnIds ?? [])].sort().join('+')
  return [
    product.id,
    selection.sizeId,
    selection.eggId,
    selection.flavourId,
    addOns,
    (selection.message ?? '').trim().toLowerCase(),
    (selection.notes ?? '').trim().toLowerCase(),
  ].join('|')
}

export function buildCartItem(product, selection, quantity = 1) {
  const { size, egg, flavour, addOns } = resolveSelection(product, selection)
  const unitPrice = calculateUnitPrice(product, selection)
  const qty = Math.max(1, Math.min(10, Number(quantity) || 1))

  const selections = {}
  function select(optionId, valueId) {
    if (!optionId || !valueId) return
    selections[optionId] = [...(selections[optionId] ?? []), valueId]
  }
  select(size?.optionId, size?.id)
  select(egg?.optionId, egg?.id)
  select(flavour?.optionId, flavour?.id)
  addOns.forEach((addOn) => select(addOn.optionId, addOn.id))

  return {
    key: makeSelectionKey(product, selection),
    productId: product.id,
    slug: product.slug,
    name: product.name,
    image: product.images[0]?.src ?? '',
    size: { id: size.id, label: size.label, serves: size.serves },
    egg: { id: egg.id, label: egg.label },
    flavour: { id: flavour.id, label: flavour.label },
    addOns: addOns.map(({ id, label, delta }) => ({ id, label, delta })),
    message: (selection.message ?? '').trim(),
    notes: (selection.notes ?? '').trim(),
    selections,
    unitPrice,
    quantity: qty,
    lineTotal: unitPrice * qty,
  }
}

export function itemConfigSummary(item) {
  const parts = [item.size?.label, item.egg?.label, item.flavour?.label]
  if (item.addOns?.length) {
    parts.push(...item.addOns.map((addOn) => addOn.label))
  }
  return parts.filter(Boolean).join(' · ')
}

export function cartSubtotal(items) {
  return items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
}

export function cartCount(items) {
  return items.reduce((sum, item) => sum + item.quantity, 0)
}

export function validateCoupon(code, subtotal) {
  const coupon = findCoupon(code)

  if (!coupon) {
    return { ok: false, discount: 0, message: 'That code isn’t recognised. Check the spelling and try again.' }
  }

  if (subtotal < coupon.minOrder) {
    const remaining = coupon.minOrder - subtotal
    return {
      ok: false,
      discount: 0,
      message: `Add ${formatINR(remaining)} more to use ${coupon.code}.`,
    }
  }

  let discount =
    coupon.type === 'percent'
      ? Math.round((subtotal * coupon.value) / 100)
      : coupon.value

  if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount)
  discount = Math.min(discount, subtotal)

  return {
    ok: true,
    coupon,
    discount,
    message: `${coupon.label} applied — you saved ${formatINR(discount)}.`,
  }
}

export function calculateAdvance(total, policy = brand.checkout) {
  const percentAdvance = Math.round((total * policy.advancePercent) / 100)
  const minimum = policy.minAdvance ?? policy.minAdvancePaise ?? brand.checkout.minAdvance
  const advance = Math.max(minimum, percentAdvance)
  return Math.min(total, advance)
}

export function calculateOrderTotals({
  items,
  discount = 0,
  deliveryFee = 0,
  paymentChoice = 'advance',
  policy = brand.checkout,
}) {
  const subtotal = cartSubtotal(items)
  const cappedDiscount = Math.min(discount, subtotal)
  const total = Math.max(0, subtotal - cappedDiscount) + deliveryFee
  const advance = calculateAdvance(total, policy)
  const payableNow = paymentChoice === 'full' ? total : advance
  const balance = Math.max(0, total - payableNow)

  return {
    subtotal,
    discount: cappedDiscount,
    deliveryFee,
    total,
    advance,
    payableNow,
    balance,
  }
}

export function isPhoneValid(phone) {
  return /^[6-9]\d{9}$/.test(String(phone ?? '').replace(/\s|-/g, ''))
}

export function isEmailValid(email) {
  if (!email) return true
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim())
}
