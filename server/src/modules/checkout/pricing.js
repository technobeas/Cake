import { ApiError } from '../../lib/apiError.js'
import { todayISO } from '../../lib/dates.js'
import { maxPreparationHours } from '../../lib/preparation.js'
import { isProductAvailable } from '../../lib/productAvailability.js'
import {
  assertCouponCustomerEligible,
  eligibleSubtotalPaise,
} from '../coupons/rules.js'

function selectionsFor(option, selections) {
  const raw = selections?.[option.id] ?? selections?.[option.slug]
  if (raw === undefined || raw === null) return []
  return Array.isArray(raw) ? raw : [raw]
}

export function priceLine(product, item, today = null) {
  if (!product || !isProductAvailable(product, today)) {
    throw ApiError.badRequest('PRODUCT_UNAVAILABLE', 'One of the cakes is no longer available.')
  }

  const quantity = Number(item.quantity)
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw ApiError.badRequest('INVALID_QUANTITY', 'Each cake must have a quantity between 1 and 20.')
  }

  const snapshot = []
  let unitPricePaise = product.basePricePaise

  for (const option of product.options ?? []) {
    let valueIds = selectionsFor(option, item.selections).filter(Boolean)
    valueIds = [...new Set(valueIds)]

    if (
      valueIds.length === 0 &&
      option.isRequired &&
      option.type === 'SINGLE'
    ) {
      const fallback = (option.values ?? []).find((value) => value.isDefault && value.isAvailable)
      if (fallback) valueIds = [fallback.id]
    }

    if (option.isRequired && valueIds.length === 0) {
      throw ApiError.badRequest('OPTION_REQUIRED', `Choose a ${option.name.toLowerCase()}.`)
    }
    if (option.type === 'SINGLE' && valueIds.length > 1) {
      throw ApiError.badRequest('OPTION_SINGLE', `Only one ${option.name.toLowerCase()} can be selected.`)
    }
    if (valueIds.length < option.minSelections) {
      throw ApiError.badRequest(
        'OPTION_MIN',
        `Choose at least ${option.minSelections} ${option.name.toLowerCase()} option.`,
      )
    }
    if (valueIds.length > option.maxSelections) {
      throw ApiError.badRequest(
        'OPTION_MAX',
        `Choose no more than ${option.maxSelections} ${option.name.toLowerCase()} options.`,
      )
    }

    const chosen = []
    for (const valueId of valueIds) {
      const value = (option.values ?? []).find((candidate) => candidate.id === valueId)
      if (!value || !value.isAvailable) {
        throw ApiError.badRequest(
          'OPTION_VALUE_UNAVAILABLE',
          `One of the selected ${option.name.toLowerCase()} options is unavailable.`,
        )
      }
      chosen.push({
        id: value.id,
        label: value.label,
        slug: value.slug,
        priceDeltaPaise: value.priceDeltaPaise,
      })
      unitPricePaise += value.priceDeltaPaise
    }

    if (chosen.length > 0) {
      snapshot.push({
        optionId: option.id,
        optionName: option.name,
        optionSlug: option.slug,
        values: chosen,
      })
    }
  }

  return {
    productId: product.id,
    name: product.name,
    slug: product.slug,
    imageUrl: product.images?.[0]?.url ?? null,
    quantity,
    unitPricePaise,
    totalPaise: unitPricePaise * quantity,
    optionsSnapshot: snapshot,
    message: item.message?.trim().slice(0, 80) || null,
    notes: item.notes?.trim().slice(0, 300) || null,
  }
}

export function calculateCart({ shop, products, items, coupon, couponContext = {} }) {
  const today = shop?.timezone ? todayISO(shop.timezone) : null
  const productMap = new Map(products.map((product) => [product.id, product]))
  const lines = items.map((item) => {
    const product = productMap.get(item.productId)
    if (!product) {
      throw ApiError.badRequest('PRODUCT_UNAVAILABLE', 'One of the cakes is no longer available.')
    }
    return priceLine(product, item, today)
  })

  const subtotalPaise = lines.reduce((sum, line) => sum + line.totalPaise, 0)
  const discount = couponDiscount(subtotalPaise, coupon, {
    ...couponContext,
    shop,
    eligibleSubtotalPaise: eligibleSubtotalPaise(lines, products, coupon),
  })
  const totalPaise = subtotalPaise - discount.amountPaise
  const advancePaise = calculateAdvance(shop, totalPaise)

  return {
    lines,
    preparationHours: maxPreparationHours(products),
    coupon: discount.coupon,
    totals: {
      subtotalPaise,
      discountPaise: discount.amountPaise,
      deliveryFeePaise: 0,
      loyaltyDiscountPaise: 0,
      totalPaise,
      advancePaise,
      balancePaise: totalPaise,
    },
  }
}

export function couponDiscount(subtotalPaise, coupon, options = {}) {
  if (!coupon) return { coupon: null, amountPaise: 0 }
  const now = options.now ?? new Date()

  if (coupon.birthdayTemplate) {
    throw ApiError.badRequest(
      'COUPON_TEMPLATE_ONLY',
      'This is a reusable birthday offer. Use the personal code prepared for the customer.',
    )
  }
  if (!coupon.isActive) {
    throw ApiError.badRequest('COUPON_INACTIVE', 'That offer is no longer available.')
  }
  if (coupon.startsAt && coupon.startsAt > now) {
    throw ApiError.badRequest('COUPON_NOT_STARTED', 'That offer is not active yet.')
  }
  if (coupon.endsAt && coupon.endsAt < now) {
    throw ApiError.badRequest('COUPON_EXPIRED', 'That offer has expired.')
  }
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
    throw ApiError.badRequest('COUPON_EXHAUSTED', 'That offer has been fully redeemed.')
  }

  assertCouponCustomerEligible(coupon, { ...options, now })

  const eligiblePaise = options.eligibleSubtotalPaise ?? subtotalPaise
  if (eligiblePaise <= 0) {
    throw ApiError.badRequest(
      'COUPON_NOT_APPLICABLE',
      'That offer does not apply to the cakes in your bag.',
    )
  }
  if (eligiblePaise < coupon.minOrderPaise) {
    throw ApiError.badRequest(
      'COUPON_MIN_ORDER',
      `That offer needs an order of at least ₹${(coupon.minOrderPaise / 100).toFixed(0)}.`,
    )
  }

  let amountPaise =
    coupon.type === 'PERCENT'
      ? Math.round((eligiblePaise * coupon.value) / 100)
      : coupon.value

  if (coupon.maxDiscountPaise !== null) {
    amountPaise = Math.min(amountPaise, coupon.maxDiscountPaise)
  }
  amountPaise = Math.min(amountPaise, eligiblePaise)

  return {
    coupon: {
      id: coupon.id,
      code: coupon.code,
      label: coupon.label,
      description: coupon.description ?? null,
      type: coupon.type,
      value: coupon.value,
      amountPaise,
      eligibleSubtotalPaise: eligiblePaise,
      endsAt: coupon.endsAt ?? null,
    },
    amountPaise,
  }
}

export function calculateAdvance(shop, totalPaise) {
  if (totalPaise <= 0) return 0
  const percentage = Math.round((totalPaise * shop.advancePercent) / 100)
  return Math.min(totalPaise, Math.max(shop.minAdvancePaise, percentage))
}

export function applyLoyaltyDiscount(totals, shop, loyaltyDiscountPaise) {
  const merchandisePaise = totals.subtotalPaise - totals.discountPaise
  const discountPaise = Math.min(
    Math.max(0, loyaltyDiscountPaise),
    Math.max(0, merchandisePaise),
  )
  const totalPaise = merchandisePaise - discountPaise + totals.deliveryFeePaise
  return {
    ...totals,
    loyaltyDiscountPaise: discountPaise,
    totalPaise,
    advancePaise: calculateAdvance(shop, totalPaise),
    balancePaise: totalPaise,
  }
}

export function applyDeliveryFee(totals, deliveryFeePaise, shop) {
  const totalPaise = totals.subtotalPaise - totals.discountPaise + deliveryFeePaise
  return {
    ...totals,
    merchandisePaise: totals.subtotalPaise - totals.discountPaise,
    deliveryFeePaise,
    totalPaise,
    advancePaise: calculateAdvance(shop, totalPaise),
    balancePaise: totalPaise,
  }
}
