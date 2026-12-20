import crypto from 'node:crypto'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { dateToISO } from '../../lib/dates.js'
import { applyLoyaltyMovement, loyaltyAccountSummary } from './loyalty.js'
import { listConsentState, recordConsent, serializeAddress, serializeCustomer } from './service.js'

const COMPLETED = 'COMPLETED'
const OPTIONAL_CONSENTS = ['MARKETING', 'BIRTHDAY', 'PUSH']

export function summariseOrderGroups(groups = []) {
  let totalOrders = 0
  let completedOrders = 0
  let lifetimeValuePaise = 0
  let lastOrderAt = null

  for (const group of groups) {
    const count = group._count?._all ?? group.count ?? 0
    totalOrders += count
    if (group.status === COMPLETED) {
      completedOrders += count
      lifetimeValuePaise += group._sum?.totalPaise ?? 0
    }
    const latest = group._max?.placedAt
    if (latest && (!lastOrderAt || latest > lastOrderAt)) lastOrderAt = latest
  }

  return {
    totalOrders,
    completedOrders,
    lifetimeValuePaise,
    averageOrderValuePaise: completedOrders
      ? Math.round(lifetimeValuePaise / completedOrders)
      : 0,
    lastOrderAt,
  }
}

export function consentFlags(profile) {
  return {
    marketing: Boolean(profile.marketingConsent),
    birthday: Boolean(profile.birthdayConsent),
    push: Boolean(profile.pushConsent),
  }
}

export function anonymisedCustomerFields(customerId) {
  return {
    name: 'Deleted customer',
    phone: `deleted-${customerId}`,
    email: null,
    birthday: null,
    internalNotes: null,
    referralCode: null,
    referredByCustomerId: null,
    marketingConsent: false,
    birthdayConsent: false,
    pushConsent: false,
  }
}

export function serializeAdminCustomerRow(profile, { groups = [], account = null, pendingDeletion = null } = {}) {
  return {
    id: profile.id,
    name: profile.name,
    phone: profile.phone,
    email: profile.email,
    birthday: profile.birthday ? dateToISO(profile.birthday) : null,
    createdAt: profile.createdAt,
    stats: summariseOrderGroups(groups),
    loyalty: {
      balance: account?.balance ?? 0,
      lifetimeEarned: account?.lifetimeEarned ?? 0,
    },
    consent: consentFlags(profile),
    pendingDeletion: pendingDeletion
      ? { id: pendingDeletion.id, requestedAt: pendingDeletion.requestedAt }
      : null,
    deletionRequestedAt: profile.deletionRequestedAt,
  }
}

function sortKeyFor(sort, summary, account, profile) {
  switch (sort) {
    case 'orders':
      return summary.totalOrders
    case 'lifetime':
      return summary.lifetimeValuePaise
    case 'points':
      return account?.balance ?? 0
    case 'name':
      return profile.name?.toLowerCase() ?? ''
    default:
      return null
  }
}

export async function listCustomers(shop, query) {
  const { q, sort = 'recent', page, limit } = query
  const where = { shopId: shop.id }

  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q } },
      { email: { contains: q, mode: 'insensitive' } },
    ]
  }
  for (const [param, field] of [
    ['marketing', 'marketingConsent'],
    ['birthday', 'birthdayConsent'],
    ['push', 'pushConsent'],
  ]) {
    if (query[param] !== undefined) where[field] = query[param]
  }

  const matches = await prisma.customerProfile.findMany({
    where,
    select: { id: true, name: true, createdAt: true },
  })

  if (matches.length === 0) {
    return { customers: [], meta: { page, limit, total: 0, pages: 0 } }
  }

  const ids = matches.map((profile) => profile.id)
  const groups =
    sort === 'lifetime' || sort === 'orders'
      ? await prisma.order.groupBy({
          by: ['customerId', 'status'],
          where: { shopId: shop.id, customerId: { in: ids } },
          _count: { _all: true },
          _sum: { totalPaise: true },
          _max: { placedAt: true },
        })
      : []
  const accounts =
    sort === 'points'
      ? await prisma.loyaltyAccount.findMany({ where: { customerId: { in: ids } } })
      : []

  const groupsByCustomer = new Map()
  for (const group of groups) {
    if (!groupsByCustomer.has(group.customerId)) groupsByCustomer.set(group.customerId, [])
    groupsByCustomer.get(group.customerId).push(group)
  }
  const accountByCustomer = new Map(accounts.map((account) => [account.customerId, account]))

  const ordered = [...matches].sort((a, b) => {
    if (sort === 'name') return (a.name ?? '').localeCompare(b.name ?? '')
    if (sort === 'recent') return b.createdAt - a.createdAt

    const aSummary = summariseOrderGroups(groupsByCustomer.get(a.id) ?? [])
    const bSummary = summariseOrderGroups(groupsByCustomer.get(b.id) ?? [])
    const aKey = sortKeyFor(sort, aSummary, accountByCustomer.get(a.id), a)
    const bKey = sortKeyFor(sort, bSummary, accountByCustomer.get(b.id), b)
    if (aKey === bKey) return b.createdAt - a.createdAt
    return bKey - aKey
  })

  const total = ordered.length
  const pages = Math.ceil(total / limit)
  const pageIds = ordered.slice((page - 1) * limit, page * limit).map((profile) => profile.id)
  if (pageIds.length === 0) {
    return { customers: [], meta: { page, limit, total, pages } }
  }

  const [profiles, pageGroups, pageAccounts, pendingDeletions] = await Promise.all([
    prisma.customerProfile.findMany({
      where: { id: { in: pageIds } },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        birthday: true,
        createdAt: true,
        marketingConsent: true,
        birthdayConsent: true,
        pushConsent: true,
        deletionRequestedAt: true,
      },
    }),
    prisma.order.groupBy({
      by: ['customerId', 'status'],
      where: { shopId: shop.id, customerId: { in: pageIds } },
      _count: { _all: true },
      _sum: { totalPaise: true },
      _max: { placedAt: true },
    }),
    prisma.loyaltyAccount.findMany({ where: { customerId: { in: pageIds } } }),
    prisma.customerDeletionRequest.findMany({
      where: { customerId: { in: pageIds }, status: 'PENDING' },
    }),
  ])

  const pageGroupsByCustomer = new Map()
  for (const group of pageGroups) {
    if (!pageGroupsByCustomer.has(group.customerId)) pageGroupsByCustomer.set(group.customerId, [])
    pageGroupsByCustomer.get(group.customerId).push(group)
  }
  const pageAccountByCustomer = new Map(pageAccounts.map((account) => [account.customerId, account]))
  const deletionByCustomer = new Map(
    pendingDeletions.map((request) => [request.customerId, request]),
  )
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]))

  return {
    customers: pageIds
      .map((id) => profileById.get(id))
      .filter(Boolean)
      .map((profile) =>
        serializeAdminCustomerRow(profile, {
          groups: pageGroupsByCustomer.get(profile.id) ?? [],
          account: pageAccountByCustomer.get(profile.id),
          pendingDeletion: deletionByCustomer.get(profile.id) ?? null,
        }),
      ),
    meta: { page, limit, total, pages },
  }
}

export async function getCustomerDetail(shop, customerId) {
  const customer = await prisma.customerProfile.findFirst({
    where: { id: customerId, shopId: shop.id },
    include: {
      loyaltyAccount: true,
      addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] },
      consents: { orderBy: { createdAt: 'desc' }, take: 100 },
      referralsMade: {
        orderBy: { createdAt: 'desc' },
        include: { referee: { select: { id: true, name: true } } },
      },
      referralReceived: true,
      deletionRequests: { orderBy: { requestedAt: 'desc' } },
    },
  })
  if (!customer) throw ApiError.notFound('CUSTOMER_NOT_FOUND', 'That customer does not exist.')

  const [groups, orders, requests, payments, ledger] = await Promise.all([
    prisma.order.groupBy({
      by: ['customerId', 'status'],
      where: { shopId: shop.id, customerId },
      _count: { _all: true },
      _sum: { totalPaise: true },
      _max: { placedAt: true },
    }),
    prisma.order.findMany({
      where: { shopId: shop.id, customerId },
      include: {
        items: true,
        payments: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { placedAt: 'desc' },
      take: 20,
    }),
    prisma.customCakeRequest.findMany({
      where: { shopId: shop.id, customerId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
    prisma.payment.findMany({
      where: { order: { shopId: shop.id, customerId } },
      include: { order: { select: { code: true, status: true } } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
    prisma.loyaltyTransaction.findMany({
      where: { shopId: shop.id, customerId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ])

  const consents = await listConsentState(prisma, shop.id, customer.id)
  const loyalty = await loyaltyAccountSummary(prisma, shop.id, customer.id)

  return {
    customer: {
      ...serializeCustomer(customer),
      internalNotes: customer.internalNotes,
      consent: consentFlags(customer),
    },
    stats: summariseOrderGroups(groups),
    loyalty: {
      ...loyalty,
      ledger: ledger.map((entry) => ({
        id: entry.id,
        type: entry.type,
        points: entry.points,
        balanceAfter: entry.balanceAfter,
        reason: entry.reason,
        orderId: entry.orderId,
        createdAt: entry.createdAt,
      })),
    },
    consents: {
      current: consents,
      history: customer.consents.map((entry) => ({
        id: entry.id,
        type: entry.type,
        granted: entry.granted,
        source: entry.source,
        policyVersion: entry.policyVersion,
        createdAt: entry.createdAt,
        revokedAt: entry.revokedAt,
      })),
    },
    addresses: customer.addresses.map(serializeAddress),
    orders: orders.map((order) => ({
      id: order.id,
      code: order.code,
      status: order.status,
      paymentStatus: order.paymentStatus,
      fulfilment: order.fulfilment,
      totalPaise: order.totalPaise,
      paidPaise: order.paidPaise,
      balancePaise: order.balancePaise,
      loyaltyPointsRedeemed: order.loyaltyPointsRedeemed,
      loyaltyPointsAwarded: order.loyaltyPointsAwarded,
      placedAt: order.placedAt,
      pickupDate: order.pickupDate ? dateToISO(order.pickupDate) : null,
      deliveryDate: order.deliveryDate ? dateToISO(order.deliveryDate) : null,
      items: order.items.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        totalPaise: item.totalPaise,
      })),
    })),
    customRequests: requests.map((request) => ({
      id: request.id,
      code: request.code,
      status: request.status,
      occasion: request.occasion,
      eventDate: request.eventDate ? dateToISO(request.eventDate) : null,
      budgetMinPaise: request.budgetMinPaise,
      budgetMaxPaise: request.budgetMaxPaise,
      createdAt: request.createdAt,
    })),
    payments: payments.map((payment) => ({
      id: payment.id,
      reference: payment.reference,
      kind: payment.kind,
      amountPaise: payment.amountPaise,
      status: payment.status,
      utr: payment.utr,
      note: payment.note,
      createdAt: payment.createdAt,
      reviewedAt: payment.reviewedAt,
      order: payment.order,
    })),
    referrals: {
      code: customer.referralCode,
      invited: customer.referralsMade.map((referral) => ({
        id: referral.id,
        referee: referral.referee,
        status: referral.status,
        rewardPoints: referral.rewardPoints,
        createdAt: referral.createdAt,
        qualifiedAt: referral.qualifiedAt,
        rewardedAt: referral.rewardedAt,
      })),
      referredBy: customer.referralReceived
        ? {
            status: customer.referralReceived.status,
            createdAt: customer.referralReceived.createdAt,
          }
        : null,
    },
    deletionRequests: customer.deletionRequests.map((request) => ({
      id: request.id,
      status: request.status,
      reason: request.reason,
      note: request.note,
      requestedAt: request.requestedAt,
      processedAt: request.processedAt,
    })),
  }
}

export async function listDeletionRequests(shop, { status = 'PENDING', page, limit }) {
  const where = { shopId: shop.id, ...(status === 'ALL' ? {} : { status }) }
  const [requests, total] = await Promise.all([
    prisma.customerDeletionRequest.findMany({
      where,
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            deletionRequestedAt: true,
          },
        },
      },
      orderBy: { requestedAt: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.customerDeletionRequest.count({ where }),
  ])

  return {
    requests: requests.map((request) => ({
      id: request.id,
      status: request.status,
      reason: request.reason,
      note: request.note,
      requestedAt: request.requestedAt,
      processedAt: request.processedAt,
      customer: request.customer,
    })),
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  }
}

async function audit(tx, { shopId, actorUserId, action, customerId, metadata, ip }) {
  await tx.auditLog.create({
    data: {
      actorUserId,
      shopId,
      action,
      entity: 'customer',
      entityId: customerId,
      metadata,
      ip,
    },
  })
}

export async function updateInternalNotes(shop, customerId, { internalNotes, actorUserId, ip }) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customerProfile.findFirst({
      where: { id: customerId, shopId: shop.id },
    })
    if (!customer) throw ApiError.notFound('CUSTOMER_NOT_FOUND', 'That customer does not exist.')

    const updated = await tx.customerProfile.update({
      where: { id: customer.id },
      data: { internalNotes: internalNotes || null },
    })
    await audit(tx, {
      shopId: shop.id,
      actorUserId,
      action: 'customer.notes_updated',
      customerId,
      metadata: { hasNotes: Boolean(internalNotes) },
      ip,
    })
    return { internalNotes: updated.internalNotes }
  })
}

export async function adjustCustomerLoyalty(
  shop,
  customerId,
  { points, reason, actorUserId, ip },
) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customerProfile.findFirst({
      where: { id: customerId, shopId: shop.id },
    })
    if (!customer) throw ApiError.notFound('CUSTOMER_NOT_FOUND', 'That customer does not exist.')

    const movement = await applyLoyaltyMovement(tx, {
      shop,
      customerId,
      points,
      reason,
      referenceKey: `adjust:${crypto.randomUUID()}`,
      type: 'ADJUST',
    })
    await audit(tx, {
      shopId: shop.id,
      actorUserId,
      action: 'customer.loyalty_adjusted',
      customerId,
      metadata: { points, reason },
      ip,
    })
    return {
      transaction: movement.transaction,
      account: await loyaltyAccountSummary(tx, shop.id, customerId),
    }
  })
}

export async function recordStudioConsent(
  shop,
  customerId,
  { type, granted, actorUserId, ip },
) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customerProfile.findFirst({
      where: { id: customerId, shopId: shop.id },
    })
    if (!customer) throw ApiError.notFound('CUSTOMER_NOT_FOUND', 'That customer does not exist.')

    const consent = await recordConsent(tx, {
      shopId: shop.id,
      customerId,
      type,
      granted,
      source: 'studio',
    })
    await audit(tx, {
      shopId: shop.id,
      actorUserId,
      action: 'customer.consent_recorded',
      customerId,
      metadata: { type, granted },
      ip,
    })
    return {
      consent: { id: consent.id, type: consent.type, granted: consent.granted },
      current: await listConsentState(tx, shop.id, customerId),
    }
  })
}

export async function resolveDeletionRequest(
  shop,
  requestId,
  { action, note, actorUserId, ip },
) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.customerDeletionRequest.findFirst({
      where: { id: requestId, shopId: shop.id },
      include: { customer: true },
    })
    if (!request) {
      throw ApiError.notFound('DELETION_REQUEST_NOT_FOUND', 'That request does not exist.')
    }
    if (request.status !== 'PENDING') {
      throw ApiError.conflict('DELETION_REQUEST_CLOSED', 'This request has already been handled.')
    }

    const now = new Date()
    const customer = request.customer

    if (action === 'REJECTED') {
      await tx.customerDeletionRequest.update({
        where: { id: request.id },
        data: { status: 'REJECTED', processedAt: now, note: note || null },
      })
      await tx.customerProfile.update({
        where: { id: customer.id },
        data: { deletionRequestedAt: null },
      })
      await audit(tx, {
        shopId: shop.id,
        actorUserId,
        action: 'customer.deletion_rejected',
        customerId: customer.id,
        metadata: { requestId: request.id, note: note || null },
        ip,
      })
      return { status: 'REJECTED', customerId: customer.id }
    }

    const account = await tx.loyaltyAccount.findUnique({ where: { customerId: customer.id } })
    if (account && account.balance > 0) {
      await applyLoyaltyMovement(tx, {
        shop,
        customerId: customer.id,
        points: -account.balance,
        reason: 'Account deletion — points cleared',
        referenceKey: `deletion:${request.id}`,
        type: 'ADJUST',
      })
    }

    await tx.customerAddress.deleteMany({ where: { customerId: customer.id } })

    for (const type of OPTIONAL_CONSENTS) {
      const flag =
        type === 'MARKETING'
          ? customer.marketingConsent
          : type === 'BIRTHDAY'
            ? customer.birthdayConsent
            : customer.pushConsent
      if (flag) {
        await recordConsent(tx, {
          shopId: shop.id,
          customerId: customer.id,
          type,
          granted: false,
          source: 'deletion',
        })
      }
    }

    if (customer.userId) {
      const [memberships, otherProfiles] = await Promise.all([
        tx.shopUser.count({ where: { userId: customer.userId, isActive: true } }),
        tx.customerProfile.count({
          where: { userId: customer.userId, id: { not: customer.id } },
        }),
      ])
      if (memberships === 0 && otherProfiles === 0) {
        await tx.refreshToken.updateMany({
          where: { userId: customer.userId, revokedAt: null },
          data: { revokedAt: now },
        })
        await tx.user.update({
          where: { id: customer.userId },
          data: {
            email: `deleted-${customer.userId}@deleted.invalid`,
            phone: null,
            name: 'Deleted customer',
            isActive: false,
          },
        })
      }
    }

    await tx.customerProfile.update({
      where: { id: customer.id },
      data: {
        ...anonymisedCustomerFields(customer.id),
        userId: null,
        deletionRequestedAt: now,
      },
    })
    await tx.customerDeletionRequest.update({
      where: { id: request.id },
      data: { status: 'PROCESSED', processedAt: now, note: note || null },
    })
    await audit(tx, {
      shopId: shop.id,
      actorUserId,
      action: 'customer.deletion_processed',
      customerId: customer.id,
      metadata: { requestId: request.id, clearedPoints: account?.balance ?? 0 },
      ip,
    })

    return { status: 'PROCESSED', customerId: customer.id }
  })
}
