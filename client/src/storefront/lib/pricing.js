import { brand } from '../data/brand'
import { findCoupon } from '../data/coupons'
import { formatINR } from '../../design-system/utilities/money'

/**
 * Cart totals are recalculated from option IDs and the catalogue, never trusted
 * from a stored display value. In production this same logic runs on the server
 * at checkout so a tampered client cannot change the price.
 */

/**
 * Every admin-defined variation, including custom ones such as Filling, Shape
 * or Colour. Older catalogue data without a generic list falls back to the
 * classic size, egg, flavour and add-on groups.
 */
export function productOptions(product) {
  if (Array.isArray(product?.options) && product.options.length > 0) {
    return product.options
  }
  const groups = []
  if (product?.sizes?.length) {
    groups.push({
      id: 'size',
      slug: 'size',
      name: 'Size',
      type: 'SINGLE',
      isRequired: true,
      minSelections: 1,
      maxSelections: 1,
      values: product.sizes,
    })
  }
  if (product?.eggOptions?.length) {
    groups.push({
      id: 'egg',
      slug: 'egg',
      name: 'Egg preference',
      type: 'SINGLE',
      isRequired: true,
      minSelections: 1,
      maxSelections: 1,
      values: product.eggOptions,
    })
  }
  if (product?.flavours?.length) {
    groups.push({
      id: 'flavour',
      slug: 'flavour',
      name: 'Flavour',
      type: 'SINGLE',
      isRequired: true,
      minSelections: 1,
      maxSelections: 1,
      values: product.flavours,
    })
  }
  if (product?.addOns?.length) {
    groups.push({
      id: 'add-ons',
      slug: 'add-ons',
      name: 'Add-ons',
      type: 'MULTI',
      isRequired: false,
      minSelections: 0,
      maxSelections: product.addOns.length,
      values: product.addOns,
    })
  }
  return groups
}

export function getDefaultSelection(product) {
  const optionValues = {}
  for (const option of productOptions(product)) {
    const values = (option.values ?? []).filter((value) => value.isAvailable !== false)
    if (option.type === 'MULTI') {
      optionValues[option.id] = values
        .filter((value) => value.isDefault)
        .map((value) => value.id)
    } else {
      const preferred = values.find((value) => value.isDefault) ?? values[0]
      optionValues[option.id] = preferred ? [preferred.id] : []
    }
  }
  return { optionValues, message: '', notes: '' }
}

export function selectedValueIds(selection, option) {
  return selection?.optionValues?.[option.id] ?? []
}

export function isValueSelected(selection, option, valueId) {
  return selectedValueIds(selection, option).includes(valueId)
}

export function selectOptionValue(product, selection, option, valueId) {
  const current = resolveOptionValues(product, selection)
  const ids = current[option.id] ?? []
  let next
  if (option.type === 'MULTI') {
    if (ids.includes(valueId)) {
      next = ids.filter((id) => id !== valueId)
    } else {
      const max = Math.max(
        1,
        Number(option.maxSelections) || (option.values?.length ?? 1),
      )
      if (ids.length >= max) return { ...selection, optionValues: { ...current } }
      next = [...ids, valueId]
    }
  } else {
    next = [valueId]
  }
  return {
    ...selection,
    optionValues: { ...current, [option.id]: next },
  }
}

/** Accept both the generic map and legacy size/egg/flavour/add-on fields. */
function resolveOptionValues(product, selection) {
  if (selection?.optionValues) return selection.optionValues
  const map = {}
  for (const option of productOptions(product)) {
    if (option.slug === 'size' && selection?.sizeId) {
      map[option.id] = [selection.sizeId]
    } else if (option.slug === 'egg' && selection?.eggId) {
      map[option.id] = [selection.eggId]
    } else if (
      (option.slug === 'flavour' || option.slug === 'flavor') &&
      selection?.flavourId
    ) {
      map[option.id] = [selection.flavourId]
    } else if (option.type === 'MULTI' && selection?.addOnIds?.length) {
      map[option.id] = [...selection.addOnIds]
    }
  }
  return map
}

export function resolveSelection(product, selection) {
  const map = resolveOptionValues(product, selection)
  const groups = []
  for (const option of productOptions(product)) {
    const ids = map[option.id] ?? []
    const values = (option.values ?? []).filter(
      (value) => ids.includes(value.id) && value.isAvailable !== false,
    )
    if (values.length > 0) groups.push({ option, values })
  }
  const pick = (...slugs) =>
    groups.find((group) => slugs.includes(group.option.slug))?.values[0] ?? null

  return {
    groups,
    size: pick('size'),
    egg: pick('egg'),
    flavour: pick('flavour', 'flavor'),
    addOns: groups
      .filter((group) => group.option.type === 'MULTI')
      .flatMap((group) => group.values),
  }
}

export function calculateUnitPrice(product, selection) {
  const { groups } = resolveSelection(product, selection)
  const extra = groups.reduce(
    (sum, group) =>
      sum + group.values.reduce((groupSum, value) => groupSum + (Number(value.delta) || 0), 0),
    0,
  )
  return product.basePrice + extra
}

export function makeSelectionKey(product, selection) {
  const map = resolveOptionValues(product, selection)
  const optionKey = productOptions(product)
    .map((option) => `${option.id}:${[...(map[option.id] ?? [])].sort().join('+')}`)
    .join(',')
  return [
    product.id,
    optionKey,
    (selection.message ?? '').trim().toLowerCase(),
    (selection.notes ?? '').trim().toLowerCase(),
  ].join('|')
}

export function buildCartItem(product, selection, quantity = 1) {
  const resolved = resolveSelection(product, selection)
  const unitPrice = calculateUnitPrice(product, selection)
  const qty = Math.max(1, Math.min(10, Number(quantity) || 1))

  const selections = {}
  for (const group of resolved.groups) {
    selections[group.option.id] = group.values.map((value) => value.id)
  }
  const options = resolved.groups.map(({ option, values }) => ({
    optionId: option.id,
    optionName: option.name,
    optionSlug: option.slug,
    type: option.type,
    values: values.map((value) => ({
      id: value.id,
      label: value.label,
      delta: Number(value.delta) || 0,
    })),
  }))

  const size = resolved.size
  const egg = resolved.egg
  const flavour = resolved.flavour

  return {
    key: makeSelectionKey(product, selection),
    productId: product.id,
    slug: product.slug,
    name: product.name,
    image: product.images[0]?.src ?? '',
    size: { id: size?.id ?? '', label: size?.label ?? '', serves: size?.serves ?? '' },
    egg: { id: egg?.id ?? '', label: egg?.label ?? '' },
    flavour: { id: flavour?.id ?? '', label: flavour?.label ?? '' },
    addOns: resolved.addOns.map(({ id, label, delta }) => ({ id, label, delta })),
    options,
    message: (selection.message ?? '').trim(),
    notes: (selection.notes ?? '').trim(),
    selections,
    unitPrice,
    quantity: qty,
    lineTotal: unitPrice * qty,
  }
}

export function itemConfigSummary(item) {
  const groups = item?.options ?? item?.optionGroups ?? []
  if (Array.isArray(groups) && groups.length > 0) {
    return groups
      .flatMap((group) => (group.values ?? []).map((value) => value.label))
      .filter(Boolean)
      .join(' · ')
  }
  const parts = [item?.size?.label, item?.egg?.label, item?.flavour?.label]
  if (item?.addOns?.length) {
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
