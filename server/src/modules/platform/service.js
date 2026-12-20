import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import {
  isValidCustomDomain,
  isValidSubdomain,
  normalizeCustomDomain,
  normalizeSubdomain,
} from '../../lib/domains.js'
import { verificationRecord, lookupTxtRecords, txtRecordMatches } from '../../lib/domainVerification.js'
import { makeShopSlug } from '../../lib/identifiers.js'
import { hashPassword } from '../../lib/password.js'
import { effectivePlatformRole, PLATFORM_ROLES } from '../../lib/platformAccess.js'
import { resolveFeatures } from '../../lib/entitlementCatalog.js'
import { getShopEntitlements, hasFeature } from '../../lib/entitlements.js'

export const SHOP_STATUSES = [
  'PENDING',
  'ACTIVE',
  'SUSPENDED',
  'TRIAL',
  'EXPIRED',
  'CANCELLED',
]

const shopInclude = {
  members: {
    where: { role: 'OWNER' },
    include: {
      user: {
        select: { id: true, name: true, email: true, phone: true, isActive: true },
      },
    },
    take: 1,
  },
  subscriptions: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    include: { plan: { select: { code: true, name: true } } },
  },
  _count: {
    select: { members: true, orders: true, products: true, customers: true },
  },
}

export function serializePlatformShop(shop) {
  return {
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    legalName: shop.legalName ?? null,
    status: shop.status,
    subdomain: shop.subdomain ?? null,
    customDomain: shop.customDomain ?? null,
    customDomainVerified: Boolean(shop.customDomainVerifiedAt),
    customDomainVerifiedAt: shop.customDomainVerifiedAt ?? null,
    domainVerification: shop.customDomain
      ? verificationRecord(shop.id, shop.customDomain)
      : null,
    phone: shop.phone ?? null,
    email: shop.email ?? null,
    logoUrl: shop.logoUrl ?? null,
    currency: shop.currency,
    timezone: shop.timezone,
    commissionBps: shop.commissionBps ?? null,
    createdAt: shop.createdAt,
    updatedAt: shop.updatedAt,
    owner: shop.members?.[0]?.user ?? null,
    subscription: shop.subscriptions?.[0] ?? null,
    counts: shop._count ?? null,
  }
}

function uniqueTarget(error) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return null
  }
  const target = error.meta?.target
  return Array.isArray(target) ? target.join(',') : String(target ?? '')
}

function slugConflictCode(target) {
  if (target.includes('slug')) return 'SHOP_SLUG_IN_USE'
  if (target.includes('subdomain')) return 'SUBDOMAIN_IN_USE'
  if (target.includes('customDomain')) return 'CUSTOM_DOMAIN_IN_USE'
  return 'SHOP_CONFLICT'
}

function assertSlug(slug) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 60) {
    throw ApiError.badRequest(
      'SHOP_SLUG_INVALID',
      'Use 3–60 lowercase letters, numbers and hyphens for the storefront slug.',
    )
  }
  return slug
}

function assertSubdomain(value) {
  if (value == null) return null
  const normalized = normalizeSubdomain(value)
  if (!isValidSubdomain(normalized)) {
    throw ApiError.badRequest(
      'SUBDOMAIN_INVALID',
      'Use 3–40 lowercase letters, numbers and hyphens; www, api, app and admin are reserved.',
    )
  }
  return normalized
}

function assertCustomDomain(value) {
  if (value == null || value === '') return null
  const normalized = normalizeCustomDomain(value)
  if (!isValidCustomDomain(normalized)) {
    throw ApiError.badRequest(
      'CUSTOM_DOMAIN_INVALID',
      'Enter a domain such as cakes.yourbakery.com without a protocol or path.',
    )
  }
  return normalized
}

export async function platformPlans() {
  return prisma.plan.findMany({
    where: { isActive: true },
    orderBy: { priceMonthlyPaise: 'asc' },
  })
}

export async function platformSummary() {
  const monthStart = new Date()
  monthStart.setUTCDate(1)
  monthStart.setUTCHours(0, 0, 0, 0)

  const [total, byStatus, customDomains, pendingVerification, newThisMonth] =
    await Promise.all([
      prisma.shop.count(),
      prisma.shop.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.shop.count({ where: { customDomain: { not: null } } }),
      prisma.shop.count({
        where: { customDomain: { not: null }, customDomainVerifiedAt: null },
      }),
      prisma.shop.count({ where: { createdAt: { gte: monthStart } } }),
    ])

  const statuses = Object.fromEntries(SHOP_STATUSES.map((status) => [status, 0]))
  for (const row of byStatus) statuses[row.status] = row._count._all

  return {
    total,
    byStatus: statuses,
    active: statuses.ACTIVE,
    trial: statuses.TRIAL,
    suspended: statuses.SUSPENDED,
    customDomains,
    pendingVerification,
    newThisMonth,
  }
}

export async function listPlatformShops({ q, status, domain, page, limit }) {
  const where = {
    ...(status ? { status } : {}),
    ...(domain === 'CUSTOM' ? { customDomain: { not: null } } : {}),
    ...(domain === 'NONE' ? { customDomain: null } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { slug: { contains: q, mode: 'insensitive' } },
            { subdomain: { contains: q, mode: 'insensitive' } },
            { customDomain: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  }

  const [shops, total] = await Promise.all([
    prisma.shop.findMany({
      where,
      include: shopInclude,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.shop.count({ where }),
  ])

  return {
    shops: shops.map(serializePlatformShop),
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  }
}

export async function getPlatformShop(shopId) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    include: shopInclude,
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')
  return serializePlatformShop(shop)
}

export async function createPlatformShop(body, { actorUserId, ip }) {
  const plan = await prisma.plan.findUnique({ where: { code: body.planCode } })
  if (!plan?.isActive) {
    throw ApiError.badRequest('PLAN_NOT_FOUND', 'That subscription plan is not available.')
  }

  const slug = assertSlug(body.slug || makeShopSlug(body.name))
  const subdomain = assertSubdomain(body.subdomain || slug)
  const customDomain = assertCustomDomain(body.customDomain)

  if (customDomain && !resolveFeatures(plan.features).custom_domain) {
    throw ApiError.badRequest(
      'PLAN_FEATURE_REQUIRED',
      `${plan.name} does not include a custom domain. Choose a plan with domains or onboard with a subdomain.`,
    )
  }

  const existingUser = await prisma.user.findUnique({ where: { email: body.ownerEmail } })
  if (existingUser) {
    throw ApiError.conflict('EMAIL_IN_USE', 'A user with that email already exists.')
  }

  const trialEndsAt = new Date(Date.now() + body.trialDays * 24 * 60 * 60 * 1000)
  const passwordHash = await hashPassword(body.ownerPassword)

  try {
    const created = await prisma.$transaction(async (tx) => {
      const shop = await tx.shop.create({
        data: {
          slug,
          name: body.name,
          status: body.status,
          subdomain,
          customDomain,
          phone: body.phone || null,
          email: body.email || null,
          logoUrl: body.logoUrl || null,
        },
      })

      const owner = await tx.user.create({
        data: {
          name: body.ownerName,
          email: body.ownerEmail,
          phone: body.ownerPhone || null,
          passwordHash,
        },
      })

      await tx.shopUser.create({
        data: { shopId: shop.id, userId: owner.id, role: 'OWNER' },
      })

      await tx.subscription.create({
        data: {
          shopId: shop.id,
          planId: plan.id,
          status: body.status === 'TRIAL' ? 'TRIALING' : 'ACTIVE',
          currentPeriodEnd: trialEndsAt,
          trialEndsAt: body.status === 'TRIAL' ? trialEndsAt : null,
        },
      })

      await tx.auditLog.create({
        data: {
          actorUserId,
          shopId: shop.id,
          action: 'shop.created',
          entity: 'shop',
          entityId: shop.id,
          metadata: {
            slug: shop.slug,
            subdomain,
            customDomain,
            planCode: plan.code,
            status: body.status,
          },
          ip,
        },
      })

      return tx.shop.findUnique({ where: { id: shop.id }, include: shopInclude })
    })

    return serializePlatformShop(created)
  } catch (error) {
    const target = uniqueTarget(error)
    if (target) {
      const code = slugConflictCode(target)
      throw ApiError.conflict(code, 'That slug, subdomain, domain or email is already in use.')
    }
    throw error
  }
}

export async function setShopCommission(shopId, body, { actorUserId, ip }) {
  const existing = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { id: true, name: true, commissionBps: true },
  })
  if (!existing) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')

  const saved = await prisma.$transaction(async (tx) => {
    const updated = await tx.shop.update({
      where: { id: existing.id },
      data: { commissionBps: body.commissionBps },
      include: shopInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: existing.id,
        action: 'shop.commission_changed',
        entity: 'shop',
        entityId: existing.id,
        metadata: {
          from: existing.commissionBps,
          to: body.commissionBps,
          note:
            body.commissionBps == null
              ? 'Falls back to the plan commission rate.'
              : undefined,
        },
        ip,
      },
    })

    return updated
  })

  return serializePlatformShop(saved)
}

export async function updatePlatformShop(shopId, body, { actorUserId, ip }) {
  const existing = await prisma.shop.findUnique({
    where: { id: shopId },
    include: {
      members: {
        where: { role: 'OWNER' },
        include: { user: true },
        take: 1,
      },
    },
  })
  if (!existing) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')

  const owner = existing.members[0]?.user ?? null
  const domainChanged =
    body.subdomain !== undefined || body.customDomain !== undefined

  const nextSubdomain =
    body.subdomain !== undefined ? assertSubdomain(body.subdomain) : undefined
  const nextCustomDomain =
    body.customDomain !== undefined ? assertCustomDomain(body.customDomain) : undefined

  if (nextCustomDomain) {
    const entitlements = await getShopEntitlements(existing.id)
    if (!hasFeature(entitlements, 'custom_domain')) {
      throw ApiError.badRequest(
        'PLAN_FEATURE_REQUIRED',
        `${entitlements.plan?.name ?? 'The current plan'} does not include a custom domain. Upgrade the plan before adding a domain.`,
      )
    }
  }

  const data = {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.legalName !== undefined ? { legalName: body.legalName || null } : {}),
    ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
    ...(body.email !== undefined ? { email: body.email || null } : {}),
    ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl || null } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(nextSubdomain !== undefined ? { subdomain: nextSubdomain } : {}),
    ...(nextCustomDomain !== undefined ? { customDomain: nextCustomDomain } : {}),
  }

  if (body.customDomain !== undefined) {
    if (nextCustomDomain && body.customDomainVerified === undefined) {
      data.customDomainVerifiedAt = null
    }
  }
  if (body.customDomainVerified !== undefined) {
    data.customDomainVerifiedAt =
      body.customDomainVerified && (nextCustomDomain ?? existing.customDomain)
        ? new Date()
        : null
  }

  if (owner) {
    const ownerData = {
      ...(body.ownerName !== undefined ? { name: body.ownerName } : {}),
      ...(body.ownerPhone !== undefined ? { phone: body.ownerPhone || null } : {}),
    }
    const emailChanged =
      body.ownerEmail !== undefined && body.ownerEmail !== owner.email
    if (emailChanged) {
      const conflict = await prisma.user.findUnique({ where: { email: body.ownerEmail } })
      if (conflict) {
        throw ApiError.conflict('EMAIL_IN_USE', 'A user with that email already exists.')
      }
      ownerData.email = body.ownerEmail
    }

    if (Object.keys(ownerData).length > 0) {
      await prisma.user.update({ where: { id: owner.id }, data: ownerData })
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.shop.update({ where: { id: existing.id }, data })

      const changes = Object.keys(data)
      if (body.status !== undefined && body.status !== existing.status) {
        await tx.auditLog.create({
          data: {
            actorUserId,
            shopId: existing.id,
            action: 'shop.status_changed',
            entity: 'shop',
            entityId: existing.id,
            metadata: { from: existing.status, to: body.status },
            ip,
          },
        })
      }
      if (domainChanged) {
        await tx.auditLog.create({
          data: {
            actorUserId,
            shopId: existing.id,
            action: 'shop.domain_updated',
            entity: 'shop',
            entityId: existing.id,
            metadata: {
              subdomain: nextSubdomain ?? existing.subdomain,
              customDomain: nextCustomDomain ?? existing.customDomain,
              verified: Boolean(data.customDomainVerifiedAt),
            },
            ip,
          },
        })
      }
      if (changes.length > 0) {
        await tx.auditLog.create({
          data: {
            actorUserId,
            shopId: existing.id,
            action: 'shop.updated',
            entity: 'shop',
            entityId: existing.id,
            metadata: { fields: changes },
            ip,
          },
        })
      }
    })
  } catch (error) {
    const target = uniqueTarget(error)
    if (target) {
      const code = slugConflictCode(target)
      throw ApiError.conflict(code, 'That subdomain or custom domain is already in use.')
    }
    throw error
  }

  return getPlatformShop(existing.id)
}

export async function listPlatformActivity({ q, action, shopId, page, limit }) {
  const where = {
    AND: [
      {
        OR: [
          { action: { startsWith: 'shop.' } },
          { action: { startsWith: 'platform_user.' } },
          { action: { startsWith: 'plan.' } },
          { action: { startsWith: 'billing.' } },
          { action: { startsWith: 'backup.' } },
        ],
      },
      ...(q
        ? [
            {
              OR: [
                { action: { contains: q, mode: 'insensitive' } },
                { entity: { contains: q, mode: 'insensitive' } },
                { shop: { name: { contains: q, mode: 'insensitive' } } },
                { shop: { slug: { contains: q, mode: 'insensitive' } } },
                { actor: { name: { contains: q, mode: 'insensitive' } } },
                { actor: { email: { contains: q, mode: 'insensitive' } } },
              ],
            },
          ]
        : []),
    ],
    ...(shopId ? { shopId } : {}),
    ...(action ? { action: { startsWith: action } } : {}),
  }

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: {
        actor: { select: { id: true, name: true, email: true } },
        shop: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ])

  return {
    activity: logs.map((log) => ({
      id: log.id,
      action: log.action,
      entity: log.entity,
      entityId: log.entityId,
      metadata: log.metadata,
      ip: log.ip,
      createdAt: log.createdAt,
      actor: log.actor,
      shop: log.shop,
    })),
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  }
}

/**
 * Per-bakery overrides sit on top of the assigned plan, so platform staff can
 * turn a single feature on or off for one shop without forking the plan.
 * Empty maps clear the override and fall back to the plan.
 */
export async function updateShopEntitlements(
  shopId,
  { features, limits, replace = false },
  { actorUserId = null, ip = null } = {},
) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { id: true, settings: true },
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery could not be found.')

  const settings = { ...shop.settings }
  const entitlements = { ...settings.entitlements }

  if (features !== undefined) {
    if (Object.keys(features).length > 0) {
      entitlements.features = replace
        ? features
        : { ...entitlements.features, ...features }
    } else delete entitlements.features
  }
  if (limits !== undefined) {
    if (Object.keys(limits).length > 0) {
      entitlements.limits = replace ? limits : { ...entitlements.limits, ...limits }
    } else delete entitlements.limits
  }

  if (Object.keys(entitlements).length > 0) settings.entitlements = entitlements
  else delete settings.entitlements

  await prisma.$transaction([
    prisma.shop.update({ where: { id: shopId }, data: { settings } }),
    prisma.auditLog.create({
      data: {
        shopId,
        actorUserId,
        action: 'shop.entitlements_updated',
        entity: 'shop',
        entityId: shopId,
        metadata: { features: features ?? null, limits: limits ?? null, replace },
        ip,
      },
    }),
  ])

  return getShopEntitlements(shopId, { includeUsage: true })
}

export async function platformDomain(shopId) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      name: true,
      customDomain: true,
      customDomainVerifiedAt: true,
    },
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')

  return {
    domain: shop.customDomain,
    verified: Boolean(shop.customDomainVerifiedAt),
    verifiedAt: shop.customDomainVerifiedAt,
    record: shop.customDomain ? verificationRecord(shop.id, shop.customDomain) : null,
  }
}

/**
 * Marks the custom domain verified only when the TXT record published by the
 * bakery matches the token this platform derives for that shop and domain.
 * DNS is injectable so the flow can be tested without network access.
 */
export async function verifyPlatformDomain(
  shopId,
  { actorUserId, ip, lookupTxt = lookupTxtRecords } = {},
) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: {
      id: true,
      name: true,
      slug: true,
      customDomain: true,
      customDomainVerifiedAt: true,
    },
  })
  if (!shop) throw ApiError.notFound('SHOP_NOT_FOUND', 'That bakery does not exist.')
  if (!shop.customDomain) {
    throw ApiError.badRequest(
      'CUSTOM_DOMAIN_MISSING',
      'Add a custom domain before verifying it.',
    )
  }

  const record = verificationRecord(shop.id, shop.customDomain)
  if (shop.customDomainVerifiedAt) {
    return { shop: await getPlatformShop(shop.id), record, alreadyVerified: true }
  }

  const values = await lookupTxt(record.host)
  if (!txtRecordMatches(values, record.value)) {
    throw ApiError.unprocessable(
      'DOMAIN_NOT_VERIFIED',
      `No matching TXT record found at ${record.host}. Publish the record, wait for DNS to propagate, then check again.`,
      { record },
    )
  }

  const now = new Date()
  await prisma.$transaction(async (tx) => {
    await tx.shop.update({
      where: { id: shop.id },
      data: { customDomainVerifiedAt: now },
    })
    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: shop.id,
        action: 'shop.domain_verified',
        entity: 'shop',
        entityId: shop.id,
        metadata: { customDomain: shop.customDomain, record: record.host },
        ip,
      },
    })
  })

  return {
    shop: await getPlatformShop(shop.id),
    record,
    alreadyVerified: false,
  }
}

export function serializePlatformUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    platformRole: effectivePlatformRole(user),
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
  }
}

export async function listPlatformTeam() {
  const users = await prisma.user.findMany({
    where: { isPlatformAdmin: true },
    orderBy: [{ createdAt: 'asc' }],
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      platformRole: true,
      isPlatformAdmin: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
  })
  return users.map(serializePlatformUser)
}

async function activeOwnersCount(excludeUserId) {
  return prisma.user.count({
    where: {
      isPlatformAdmin: true,
      isActive: true,
      platformRole: 'OWNER',
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
  })
}

async function assertOwnerSurvives(userId, next) {
  const losesOwner = next.platformRole !== undefined && next.platformRole !== 'OWNER'
  const deactivated = next.isActive === false
  if (!losesOwner && !deactivated) return

  const remaining = await activeOwnersCount(userId)
  if (remaining === 0) {
    throw ApiError.badRequest(
      'LAST_PLATFORM_OWNER',
      'Keep at least one active platform owner before changing this account.',
    )
  }
}

export async function createPlatformTeamMember(body, { actorUserId, ip }) {
  const existing = await prisma.user.findUnique({ where: { email: body.email } })
  if (existing) {
    throw ApiError.conflict('EMAIL_IN_USE', 'A user with that email already exists.')
  }

  const user = await prisma.user.create({
    data: {
      name: body.name,
      email: body.email,
      phone: body.phone || null,
      passwordHash: await hashPassword(body.password),
      isPlatformAdmin: true,
      platformRole: body.platformRole,
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId,
      action: 'platform_user.created',
      entity: 'platform_user',
      entityId: user.id,
      metadata: { email: user.email, role: body.platformRole },
      ip,
    },
  })

  return serializePlatformUser(user)
}

export async function updatePlatformTeamMember(userId, body, { actorUserId, ip }) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user?.isPlatformAdmin) {
    throw ApiError.notFound('PLATFORM_USER_NOT_FOUND', 'That platform user does not exist.')
  }
  if (userId === actorUserId && body.isActive === false) {
    throw ApiError.badRequest('CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account.')
  }

  if (body.platformRole !== undefined) {
    if (!PLATFORM_ROLES.includes(body.platformRole)) {
      throw ApiError.badRequest('PLATFORM_ROLE_INVALID', 'Choose owner, admin or support.')
    }
    await assertOwnerSurvives(userId, body)
  }
  if (body.isActive === false) await assertOwnerSurvives(userId, body)

  const nextRole = body.platformRole ?? effectivePlatformRole(user)
  const data = {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
    ...(body.platformRole !== undefined ? { platformRole: body.platformRole } : {}),
    ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    ...(body.password ? { passwordHash: await hashPassword(body.password) } : {}),
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data })

    if (body.isActive === false || body.password) {
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }

    const roleChanged =
      body.platformRole !== undefined &&
      body.platformRole !== effectivePlatformRole(user)
    if (roleChanged) {
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'platform_user.role_changed',
          entity: 'platform_user',
          entityId: user.id,
          metadata: { from: effectivePlatformRole(user), to: nextRole },
          ip,
        },
      })
    }
    if (body.isActive !== undefined && body.isActive !== user.isActive) {
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: body.isActive ? 'platform_user.activated' : 'platform_user.deactivated',
          entity: 'platform_user',
          entityId: user.id,
          metadata: { email: user.email },
          ip,
        },
      })
    }
    if (body.password) {
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'platform_user.password_reset',
          entity: 'platform_user',
          entityId: user.id,
          metadata: { email: user.email },
          ip,
        },
      })
    }
    if (body.name !== undefined || body.phone !== undefined) {
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'platform_user.updated',
          entity: 'platform_user',
          entityId: user.id,
          metadata: { fields: Object.keys(body) },
          ip,
        },
      })
    }
  })

  return serializePlatformUser(await prisma.user.findUnique({ where: { id: user.id } }))
}
