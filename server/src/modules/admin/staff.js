import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { assertLimit, getShopEntitlements } from '../../lib/entitlements.js'
import { hashPassword } from '../../lib/password.js'
import { effectivePermissionSet, isValidRole, ROLE_LABELS, normalizePermissionList, staffCatalog } from '../../lib/staffPermissions.js'
import { validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'

const router = Router()

const passwordSchema = z.string().min(8).max(200)

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(32).optional().or(z.literal('')),
  password: passwordSchema,
  role: z.string().trim().min(2).max(40).default('ORDER_MANAGER'),
  permissions: z.array(z.string().trim().max(80)).max(100).optional().default([]),
})

const updateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    role: z.string().trim().min(2).max(40).optional(),
    permissions: z.array(z.string().trim().max(80)).max(100).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Provide at least one field to update.',
  })

function serializeMember(membership) {
  const grants = effectivePermissionSet(membership.role, membership.permissions)
  return {
    id: membership.id,
    userId: membership.userId,
    name: membership.user?.name ?? null,
    email: membership.user?.email ?? null,
    phone: membership.user?.phone ?? null,
    role: membership.role,
    roleLabel: ROLE_LABELS[membership.role] ?? membership.role,
    isActive: membership.isActive,
    permissions: membership.permissions,
    effectivePermissions: [...grants],
    lastLoginAt: membership.user?.lastLoginAt ?? null,
    createdAt: membership.createdAt,
  }
}

function serializeSession(session) {
  return {
    id: session.id,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    rememberMe: session.rememberMe,
    ip: session.ip,
    userAgent: session.userAgent,
  }
}

async function audit(req, action, metadata = {}, tx = prisma) {
  await tx.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action,
      entity: 'ShopUser',
      entityId: metadata.membershipId ?? null,
      metadata,
      ip: req.ip,
    },
  })
}

async function activeOwnerCount(shopId) {
  return prisma.shopUser.count({ where: { shopId, role: 'OWNER', isActive: true } })
}

/** A manager may not touch an owner row, and only an owner may mint another owner. */
function assertRoleAuthority(actor, targetRole, nextRole) {
  const actorIsOwner = actor.role === 'OWNER'
  if (!actorIsOwner && (targetRole === 'OWNER' || nextRole === 'OWNER')) {
    throw ApiError.forbidden('Only the bakery owner can manage owner accounts.')
  }
}

function assertAssignableRole(actor, role) {
  if (!isValidRole(role)) {
    throw ApiError.badRequest('INVALID_ROLE', 'Choose one of the studio roles.')
  }
  assertRoleAuthority(actor, null, role)
}

function parsePermissions(input) {
  const { permissions, unknown } = normalizePermissionList(input)
  if (unknown.length > 0) {
    throw ApiError.badRequest('UNKNOWN_PERMISSION', 'Some permissions are not recognised.', {
      permissions: unknown,
    })
  }
  return permissions
}

function resetTokenFor(userId, shopId, req) {
  const token = crypto.randomBytes(32).toString('base64url')
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  return {
    token,
    create: prisma.passwordResetToken.create({
      data: {
        userId,
        shopId,
        tokenHash,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        requestedIp: String(req.ip ?? '').slice(0, 120) || null,
      },
    }),
  }
}

router.get('/', shopMember('staff.view'), async (req, res) => {
  const memberships = await prisma.shopUser.findMany({
    where: { shopId: req.shop.id },
    include: { user: true },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
  })

  res.json({
    data: {
      members: memberships.map(serializeMember),
      catalog: staffCatalog(),
      actor: {
        userId: req.user.id,
        role: req.membership.role,
        canManage: req.membership.role === 'OWNER' ||
          effectivePermissionSet(req.membership.role, req.membership.permissions).has('staff.manage'),
      },
    },
  })
})

router.post('/', shopMember('staff.manage'), validate(createSchema), async (req, res) => {
  const { name, email, phone, password, role, permissions } = req.body
  assertAssignableRole(req.membership, role)
  const extras = parsePermissions(permissions)

  const entitlements = await getShopEntitlements(req.shop.id)
  const used = await prisma.shopUser.count({
    where: { shopId: req.shop.id, isActive: true },
  })
  assertLimit(entitlements, 'staff', used)

  const existing = await prisma.user.findUnique({
    where: { email },
    include: { memberships: { where: { shopId: req.shop.id } } },
  })

  if (existing?.memberships.length) {
    throw ApiError.conflict(
      'STAFF_ALREADY_EXISTS',
      'That email already has a studio account for this bakery.',
    )
  }
  if (existing && !existing.isActive) {
    throw ApiError.conflict(
      'ACCOUNT_DEACTIVATED',
      'That email belongs to a deactivated account. Reactivate it instead.',
    )
  }
  if (phone) {
    const phoneOwner = await prisma.user.findUnique({ where: { phone } })
    if (phoneOwner && phoneOwner.id !== existing?.id) {
      throw ApiError.conflict('PHONE_IN_USE', 'That phone number is linked to another account.')
    }
  }

  const passwordHash = await hashPassword(password)

  const membership = await prisma.$transaction(async (tx) => {
    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { name, ...(phone ? { phone } : {}) },
        })
      : await tx.user.create({
          data: { name, email, phone: phone || null, passwordHash },
        })

    const created = await tx.shopUser.create({
      data: {
        shopId: req.shop.id,
        userId: user.id,
        role,
        permissions: extras,
        isActive: true,
      },
      include: { user: true },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action: 'staff.created',
        entity: 'ShopUser',
        entityId: created.id,
        metadata: { role, permissions: extras, userId: user.id },
        ip: req.ip,
      },
    })

    return created
  })

  res.status(201).json({ data: { member: serializeMember(membership) } })
})

router.patch('/:membershipId', shopMember('staff.manage'), validate(updateSchema), async (req, res) => {
  const target = await prisma.shopUser.findUnique({
    where: { id: req.params.membershipId },
    include: { user: true },
  })

  if (!target || target.shopId !== req.shop.id) {
    throw ApiError.notFound('That team member is not part of this bakery.')
  }

  const actorIsOwner = req.membership.role === 'OWNER'
  const isSelf = target.userId === req.user.id
  const body = req.body

  if (isSelf && body.role !== undefined && body.role !== target.role) {
    throw ApiError.badRequest('SELF_ROLE_CHANGE', 'You cannot change your own role.')
  }
  if (isSelf && body.isActive === false) {
    throw ApiError.badRequest('SELF_DEACTIVATION', 'You cannot deactivate your own account.')
  }

  assertRoleAuthority(req.membership, target.role, body.role)

  if (body.role !== undefined) assertAssignableRole(req.membership, body.role)

  if (target.role === 'OWNER' && body.isActive === false && actorIsOwner) {
    const owners = await activeOwnerCount(req.shop.id)
    if (owners <= 1) {
      throw ApiError.badRequest(
        'LAST_OWNER',
        'This is the last active owner. Promote another owner before deactivating this account.',
      )
    }
  }

  const permissions = body.permissions !== undefined ? parsePermissions(body.permissions) : undefined

  const data = {
    ...(body.role !== undefined ? { role: body.role } : {}),
    ...(permissions !== undefined ? { permissions } : {}),
    ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
  }

  const updateUser = {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
    ...(body.isActive === true ? { isActive: true } : {}),
  }

  const membership = await prisma.$transaction(async (tx) => {
    if (Object.keys(updateUser).length > 0) {
      await tx.user.update({ where: { id: target.userId }, data: updateUser })
    }

    const updated = await tx.shopUser.update({
      where: { id: target.id },
      data,
      include: { user: true },
    })

    if (body.isActive === false) {
      await tx.refreshToken.updateMany({
        where: { userId: target.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      })

      const remaining = await tx.shopUser.count({
        where: { userId: target.userId, isActive: true },
      })
      // A platform administrator keeps a working account even if their bakery
      // membership is paused; bakery-only accounts are locked at the same time.
      if (remaining === 0 && !target.user.isPlatformAdmin) {
        await tx.user.update({ where: { id: target.userId }, data: { isActive: false } })
      }
    }

    const action =
      body.isActive === false
        ? 'staff.deactivated'
        : body.isActive === true
          ? 'staff.reactivated'
          : permissions !== undefined
            ? 'staff.permissions_changed'
            : 'staff.updated'

    await tx.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action,
        entity: 'ShopUser',
        entityId: updated.id,
        metadata: {
          membershipId: updated.id,
          userId: updated.userId,
          changed: Object.keys(body),
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(permissions !== undefined ? { permissions } : {}),
        },
        ip: req.ip,
      },
    })

    return updated
  })

  res.json({ data: { member: serializeMember(membership) } })
})

router.post('/:membershipId/password-reset', shopMember('staff.manage'), async (req, res) => {
  const target = await prisma.shopUser.findUnique({
    where: { id: req.params.membershipId },
    include: { user: true },
  })

  if (!target || target.shopId !== req.shop.id) {
    throw ApiError.notFound('That team member is not part of this bakery.')
  }
  assertRoleAuthority(req.membership, target.role)

  const reset = resetTokenFor(target.userId, req.shop.id, req)

  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: target.userId, usedAt: null },
      data: { usedAt: new Date() },
    }),
    reset.create,
    prisma.auditLog.create({
      data: {
        actorUserId: req.user.id,
        shopId: req.shop.id,
        action: 'staff.password_reset_link',
        entity: 'ShopUser',
        entityId: target.id,
        metadata: { membershipId: target.id, userId: target.userId },
        ip: req.ip,
      },
    }),
  ])

  const payload = { requested: true, expiresInMinutes: 60 }
  // Mail delivery is not wired yet, so development hands the link to the owner.
  if (process.env.NODE_ENV !== 'production') payload.resetToken = reset.token

  res.json({ data: payload })
})

router.get('/:membershipId/sessions', shopMember('staff.manage'), async (req, res) => {
  const target = await prisma.shopUser.findUnique({
    where: { id: req.params.membershipId },
  })
  if (!target || target.shopId !== req.shop.id) {
    throw ApiError.notFound('That team member is not part of this bakery.')
  }
  assertRoleAuthority(req.membership, target.role)

  const sessions = await prisma.refreshToken.findMany({
    where: {
      userId: target.userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    take: 25,
  })

  res.json({ data: { sessions: sessions.map(serializeSession) } })
})

router.post('/:membershipId/sessions/revoke', shopMember('staff.manage'), async (req, res) => {
  const target = await prisma.shopUser.findUnique({
    where: { id: req.params.membershipId },
  })
  if (!target || target.shopId !== req.shop.id) {
    throw ApiError.notFound('That team member is not part of this bakery.')
  }
  assertRoleAuthority(req.membership, target.role)

  const result = await prisma.refreshToken.updateMany({
    where: { userId: target.userId, revokedAt: null },
    data: { revokedAt: new Date() },
  })

  await audit(req, 'staff.sessions_revoked', {
    membershipId: target.id,
    userId: target.userId,
    revoked: result.count,
  })

  res.json({ data: { revoked: result.count } })
})

export default router
