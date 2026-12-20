import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { dateToISO, isoToDate } from '../../lib/dates.js'
import {
  CANCELLED_STATUSES,
  assertCouponConfiguration,
  couponDescription,
  couponStatus,
  isCouponRestricted,
} from './rules.js'

const REDEEMABLE = { notIn: CANCELLED_STATUSES }

function dateOnly(value, endOfDay = false) {
  if (!value) return null
  const date = isoToDate(value)
  if (endOfDay) date.setUTCHours(23, 59, 59, 999)
  return date
}

export function serializeAdminCoupon(coupon, now = new Date()) {
  return {
    id: coupon.id,
    code: coupon.code,
    label: coupon.label,
    description: coupon.description ?? null,
    type: coupon.type,
    value: coupon.value,
    offer: couponDescription(coupon),
    minOrderPaise: coupon.minOrderPaise,
    maxDiscountPaise: coupon.maxDiscountPaise,
    usageLimit: coupon.usageLimit,
    perCustomerLimit: coupon.perCustomerLimit,
    usedCount: coupon.usedCount,
    isActive: coupon.isActive,
    startsAt: coupon.startsAt ? dateToISO(coupon.startsAt) : null,
    endsAt: coupon.endsAt ? dateToISO(coupon.endsAt) : null,
    firstOrderOnly: coupon.firstOrderOnly,
    newCustomerOnly: coupon.newCustomerOnly,
    birthdayOnly: coupon.birthdayOnly,
    birthdayTemplate: coupon.birthdayTemplate ?? false,
    eligibleProductIds: coupon.eligibleProductIds ?? [],
    eligibleCategoryIds: coupon.eligibleCategoryIds ?? [],
    restricted: isCouponRestricted(coupon),
    status: couponStatus(coupon, now),
    createdAt: coupon.createdAt,
    updatedAt: coupon.updatedAt,
  }
}

async function couponTotals(shopId, couponId = null) {
  const base = { shopId, couponId: couponId ? couponId : { not: null } }
  const [redeemable, cancelled, uniqueCustomers] = await Promise.all([
    prisma.order.aggregate({
      where: { ...base, status: REDEEMABLE },
      _sum: { discountPaise: true },
      _count: { _all: true },
    }),
    prisma.order.count({ where: { ...base, status: { in: CANCELLED_STATUSES } } }),
    prisma.order.groupBy({
      by: ['customerId'],
      where: { ...base, status: REDEEMABLE },
    }),
  ])

  return {
    discountGivenPaise: redeemable._sum.discountPaise ?? 0,
    redemptions: (redeemable._count._all ?? 0) + cancelled,
    redeemableRedemptions: redeemable._count._all ?? 0,
    cancelledRedemptions: cancelled,
    uniqueCustomers: uniqueCustomers.length,
  }
}

export async function listCoupons(shopId, { q, status = 'ALL', page, limit }, now = new Date()) {
  const where = {
    shopId,
    ...(q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { label: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [coupons, totals] = await Promise.all([
    prisma.coupon.findMany({ where, orderBy: { createdAt: 'desc' } }),
    couponTotals(shopId),
  ])

  const rows = coupons.map((coupon) => serializeAdminCoupon(coupon, now))
  const filtered = status === 'ALL' ? rows : rows.filter((coupon) => coupon.status === status)
  const total = filtered.length
  const pages = Math.ceil(total / limit)

  return {
    coupons: filtered.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total, pages },
    summary: {
      ...totals,
      active: rows.filter((coupon) => coupon.status === 'ACTIVE').length,
      scheduled: rows.filter((coupon) => coupon.status === 'SCHEDULED').length,
      expired: rows.filter((coupon) => coupon.status === 'EXPIRED').length,
      exhausted: rows.filter((coupon) => coupon.status === 'EXHAUSTED').length,
      inactive: rows.filter((coupon) => coupon.status === 'INACTIVE').length,
      totalCoupons: rows.length,
    },
  }
}

export async function getCoupon(shopId, couponId, now = new Date()) {
  const coupon = await prisma.coupon.findFirst({ where: { id: couponId, shopId } })
  if (!coupon) throw ApiError.notFound('COUPON_NOT_FOUND', 'That coupon does not exist.')

  return {
    coupon: serializeAdminCoupon(coupon, now),
    summary: await couponTotals(shopId, coupon.id),
  }
}

export async function getCouponReport(shopId, couponId, { page, limit }, now = new Date()) {
  const coupon = await prisma.coupon.findFirst({ where: { id: couponId, shopId } })
  if (!coupon) throw ApiError.notFound('COUPON_NOT_FOUND', 'That coupon does not exist.')

  const where = { shopId, couponId: coupon.id }
  const [orders, total, aggregate, uniqueCustomers, cancelled] = await Promise.all([
    prisma.order.findMany({
      where,
      include: {
        customer: { select: { id: true, name: true, phone: true, email: true } },
      },
      orderBy: { placedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.order.count({ where }),
    prisma.order.aggregate({
      where: { ...where, status: REDEEMABLE },
      _sum: { discountPaise: true },
      _min: { placedAt: true },
      _max: { placedAt: true },
    }),
    prisma.order.groupBy({ by: ['customerId'], where: { ...where, status: REDEEMABLE } }),
    prisma.order.count({ where: { ...where, status: { in: CANCELLED_STATUSES } } }),
  ])

  return {
    coupon: serializeAdminCoupon(coupon, now),
    redemptions: orders.map((order) => ({
      id: order.id,
      code: order.code,
      status: order.status,
      paymentStatus: order.paymentStatus,
      placedAt: order.placedAt,
      discountPaise: order.discountPaise,
      subtotalPaise: order.subtotalPaise,
      totalPaise: order.totalPaise,
      customer: order.customer
        ? {
            id: order.customer.id,
            name: order.customer.name,
            phone: order.customer.phone,
            email: order.customer.email,
          }
        : null,
    })),
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
    summary: {
      redemptions: total,
      discountGivenPaise: aggregate._sum.discountPaise ?? 0,
      uniqueCustomers: uniqueCustomers.length,
      cancelledRedemptions: cancelled,
      firstRedeemedAt: aggregate._min.placedAt,
      lastRedeemedAt: aggregate._max.placedAt,
    },
  }
}

async function assertEligibilityBelongs(shopId, ids, model) {
  if (!ids || ids.length === 0) return
  const unique = [...new Set(ids)]
  const count = await prisma[model].count({ where: { shopId, id: { in: unique } } })
  if (count !== unique.length) {
    throw ApiError.badRequest(
      'COUPON_ELIGIBILITY_INVALID',
      'One of the selected products or categories does not belong to this bakery.',
    )
  }
}

async function assertEligibility(shopId, { eligibleProductIds, eligibleCategoryIds }) {
  await assertEligibilityBelongs(shopId, eligibleProductIds, 'product')
  await assertEligibilityBelongs(shopId, eligibleCategoryIds, 'category')
}

function audit(tx, { shopId, actorUserId, action, couponId, metadata, ip }) {
  return tx.auditLog.create({
    data: {
      actorUserId,
      shopId,
      action,
      entity: 'coupon',
      entityId: couponId,
      metadata,
      ip,
    },
  })
}

function createData(body) {
  return {
    shopId: body.shopId,
    code: body.code,
    label: body.label,
    description: body.description || null,
    type: body.type,
    value: body.value,
    minOrderPaise: body.minOrderPaise ?? 0,
    maxDiscountPaise: body.maxDiscountPaise ?? null,
    usageLimit: body.usageLimit ?? null,
    perCustomerLimit: body.perCustomerLimit ?? null,
    isActive: body.isActive ?? true,
    startsAt: dateOnly(body.startsAt),
    endsAt: dateOnly(body.endsAt, true),
    firstOrderOnly: body.firstOrderOnly ?? false,
    newCustomerOnly: body.newCustomerOnly ?? false,
    birthdayOnly: body.birthdayOnly ?? false,
    birthdayTemplate: body.birthdayTemplate ?? false,
    eligibleProductIds: body.eligibleProductIds ?? [],
    eligibleCategoryIds: body.eligibleCategoryIds ?? [],
  }
}

function knownCodeConflict(error) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    Array.isArray(error.meta?.target) &&
    error.meta.target.includes('code')
  )
}

export async function createCoupon(shopId, body, { actorUserId, ip }) {
  await assertEligibility(shopId, body)
  const data = createData({ ...body, shopId })
  assertCouponConfiguration(data)

  try {
    return await prisma.$transaction(async (tx) => {
      const coupon = await tx.coupon.create({ data })
      await audit(tx, {
        shopId,
        actorUserId,
        action: 'coupon.created',
        couponId: coupon.id,
        metadata: { code: coupon.code, type: coupon.type, value: coupon.value },
        ip,
      })
      return serializeAdminCoupon(coupon)
    })
  } catch (error) {
    if (knownCodeConflict(error)) {
      throw ApiError.conflict('COUPON_CODE_EXISTS', 'A coupon with that code already exists.')
    }
    throw error
  }
}

export async function updateCoupon(shopId, couponId, body, { actorUserId, ip }) {
  const existing = await prisma.coupon.findFirst({ where: { id: couponId, shopId } })
  if (!existing) throw ApiError.notFound('COUPON_NOT_FOUND', 'That coupon does not exist.')

  await assertEligibility(shopId, body)

  const data = {
    ...(body.code !== undefined ? { code: body.code } : {}),
    ...(body.label !== undefined ? { label: body.label } : {}),
    ...(body.description !== undefined ? { description: body.description || null } : {}),
    ...(body.type !== undefined ? { type: body.type } : {}),
    ...(body.value !== undefined ? { value: body.value } : {}),
    ...(body.minOrderPaise !== undefined ? { minOrderPaise: body.minOrderPaise } : {}),
    ...(body.maxDiscountPaise !== undefined
      ? { maxDiscountPaise: body.maxDiscountPaise }
      : {}),
    ...(body.usageLimit !== undefined ? { usageLimit: body.usageLimit } : {}),
    ...(body.perCustomerLimit !== undefined
      ? { perCustomerLimit: body.perCustomerLimit }
      : {}),
    ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    ...(body.startsAt !== undefined ? { startsAt: dateOnly(body.startsAt) } : {}),
    ...(body.endsAt !== undefined ? { endsAt: dateOnly(body.endsAt, true) } : {}),
    ...(body.firstOrderOnly !== undefined ? { firstOrderOnly: body.firstOrderOnly } : {}),
    ...(body.newCustomerOnly !== undefined ? { newCustomerOnly: body.newCustomerOnly } : {}),
    ...(body.birthdayOnly !== undefined ? { birthdayOnly: body.birthdayOnly } : {}),
    ...(body.birthdayOnly === false && body.birthdayTemplate === undefined
      ? { birthdayTemplate: false }
      : {}),
    ...(body.birthdayTemplate !== undefined
      ? { birthdayTemplate: body.birthdayTemplate }
      : {}),
    ...(body.eligibleProductIds !== undefined
      ? { eligibleProductIds: body.eligibleProductIds }
      : {}),
    ...(body.eligibleCategoryIds !== undefined
      ? { eligibleCategoryIds: body.eligibleCategoryIds }
      : {}),
  }

  assertCouponConfiguration({ ...existing, ...data })

  try {
    return await prisma.$transaction(async (tx) => {
      const coupon = await tx.coupon.update({ where: { id: existing.id }, data })
      await audit(tx, {
        shopId,
        actorUserId,
        action: 'coupon.updated',
        couponId: coupon.id,
        metadata: { fields: Object.keys(data), code: coupon.code },
        ip,
      })
      return serializeAdminCoupon(coupon)
    })
  } catch (error) {
    if (knownCodeConflict(error)) {
      throw ApiError.conflict('COUPON_CODE_EXISTS', 'A coupon with that code already exists.')
    }
    throw error
  }
}

export async function couponOptions(shopId) {
  const [categories, products] = await Promise.all([
    prisma.category.findMany({
      where: { shopId, isActive: true },
      select: { id: true, name: true, slug: true },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    }),
    prisma.product.findMany({
      where: { shopId, status: 'ACTIVE' },
      select: { id: true, name: true, slug: true, categoryId: true },
      orderBy: { name: 'asc' },
    }),
  ])

  return { categories, products }
}
