import { ApiError } from '../../lib/apiError.js'
import {
  BIRTHDAY_WINDOW_DAYS,
  isWithinBirthdayWindow,
  todayISO,
} from '../../lib/dates.js'

export const NEW_CUSTOMER_WINDOW_DAYS = 30
export const CANCELLED_STATUSES = ['CANCELLED']

export const COUPON_STATUSES = ['ACTIVE', 'SCHEDULED', 'EXPIRED', 'EXHAUSTED', 'INACTIVE']

/**
 * Coupon state is derived, never stored: the same row can move from scheduled
 * to active to exhausted as time and orders pass.
 */
export function couponStatus(coupon, now = new Date()) {
  if (!coupon) return 'INACTIVE'
  if (!coupon.isActive) return 'INACTIVE'
  if (coupon.startsAt && coupon.startsAt > now) return 'SCHEDULED'
  if (coupon.endsAt && coupon.endsAt < now) return 'EXPIRED'
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return 'EXHAUSTED'
  return 'ACTIVE'
}

export function isCouponRestricted(coupon) {
  if (!coupon) return false
  return (
    (coupon.eligibleProductIds?.length ?? 0) > 0 ||
    (coupon.eligibleCategoryIds?.length ?? 0) > 0
  )
}

/**
 * Only the eligible portion of the bag earns the discount. With no eligibility
 * configured the whole merchandise subtotal qualifies.
 */
export function eligibleSubtotalPaise(lines = [], products = [], coupon = null) {
  const productIds = new Set(coupon?.eligibleProductIds ?? [])
  const categoryIds = new Set(coupon?.eligibleCategoryIds ?? [])

  if (productIds.size === 0 && categoryIds.size === 0) {
    return lines.reduce((sum, line) => sum + line.totalPaise, 0)
  }

  const productsById = new Map(products.map((product) => [product.id, product]))
  return lines.reduce((sum, line) => {
    const product = productsById.get(line.productId)
    const matchesProduct = productIds.has(line.productId)
    const matchesCategory = Boolean(product?.categoryId) && categoryIds.has(product.categoryId)
    return matchesProduct || matchesCategory ? sum + line.totalPaise : sum
  }, 0)
}

export function assertCouponConfiguration(coupon) {
  if (!coupon) return
  if (coupon.type === 'PERCENT' && (coupon.value < 1 || coupon.value > 100)) {
    throw ApiError.badRequest(
      'COUPON_PERCENT_INVALID',
      'A percentage offer must be between 1% and 100%.',
    )
  }
  if (coupon.type === 'FIXED' && coupon.value < 1) {
    throw ApiError.badRequest('COUPON_VALUE_INVALID', 'A fixed offer must be at least ₹1.')
  }
  if (coupon.maxDiscountPaise != null && coupon.maxDiscountPaise < 1) {
    throw ApiError.badRequest(
      'COUPON_MAX_DISCOUNT_INVALID',
      'The maximum discount must be greater than zero.',
    )
  }
  if (coupon.startsAt && coupon.endsAt && coupon.startsAt > coupon.endsAt) {
    throw ApiError.badRequest(
      'COUPON_DATES_INVALID',
      'The offer must end on or after the day it starts.',
    )
  }
  if (coupon.birthdayTemplate && !coupon.birthdayOnly) {
    throw ApiError.badRequest(
      'COUPON_BIRTHDAY_TEMPLATE_INVALID',
      'A birthday offer must also be limited to birthdays.',
    )
  }
}

export function couponDescription(coupon) {
  if (!coupon) return ''
  if (coupon.type === 'PERCENT') {
    const cap = coupon.maxDiscountPaise ? ` up to ₹${Math.round(coupon.maxDiscountPaise / 100)}` : ''
    return `${coupon.value}% off${cap}`
  }
  return `₹${Math.round(coupon.value / 100)} off`
}

/**
 * Customer-scoped rules. `orderCount` and `redemptionCount` are supplied by the
 * caller so this stays a pure, testable check. A missing customer means a guest
 * checkout, where only rules we can verify from the phone number are enforced.
 */
export function assertCouponCustomerEligible(
  coupon,
  { customer = null, orderCount = 0, redemptionCount = 0, shop = null, now = new Date() } = {},
) {
  if (!coupon) return

  if (coupon.birthdayOnly) {
    if (!customer?.birthday) {
      throw ApiError.badRequest(
        'COUPON_BIRTHDAY_ACCOUNT_REQUIRED',
        'This birthday offer needs a signed-in account with your birthday saved.',
      )
    }
    const today = todayISO(shop?.timezone ?? 'Asia/Kolkata', now)
    if (!isWithinBirthdayWindow(customer.birthday, today, BIRTHDAY_WINDOW_DAYS)) {
      throw ApiError.badRequest(
        'COUPON_BIRTHDAY_ONLY',
        `This offer is only available within ${BIRTHDAY_WINDOW_DAYS} days of your birthday.`,
      )
    }
  }

  if (coupon.firstOrderOnly && orderCount > 0) {
    throw ApiError.badRequest(
      'COUPON_FIRST_ORDER_ONLY',
      'This welcome offer is only available on a first order.',
    )
  }

  if (coupon.newCustomerOnly) {
    if (!customer) {
      throw ApiError.badRequest(
        'COUPON_NEW_CUSTOMER_ONLY',
        'This new-customer offer needs a signed-in account.',
      )
    }
    const cutoff = new Date(now.getTime() - NEW_CUSTOMER_WINDOW_DAYS * 24 * 60 * 60 * 1000)
    if (customer.createdAt < cutoff) {
      throw ApiError.badRequest(
        'COUPON_NEW_CUSTOMER_ONLY',
        `This offer is for accounts created in the last ${NEW_CUSTOMER_WINDOW_DAYS} days.`,
      )
    }
  }

  if (customer && coupon.perCustomerLimit != null && redemptionCount >= coupon.perCustomerLimit) {
    throw ApiError.badRequest(
      'COUPON_CUSTOMER_LIMIT',
      coupon.perCustomerLimit === 1
        ? 'You have already used this offer.'
        : `This offer can be used ${coupon.perCustomerLimit} times per customer.`,
    )
  }
}
