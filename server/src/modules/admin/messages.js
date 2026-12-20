import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'

const router = Router()

const STATUSES = ['NEW', 'READ', 'REPLIED', 'ARCHIVED']

const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
})

const updateSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    adminNote: z.string().trim().max(2000).optional(),
  })
  .refine((value) => value.status !== undefined || value.adminNote !== undefined, {
    message: 'Choose a status or add a note.',
  })

function serializeMessage(item) {
  return {
    id: item.id,
    name: item.name,
    phone: item.phone,
    email: item.email,
    message: item.message,
    status: item.status,
    adminNote: item.adminNote,
    handledAt: item.handledAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

router.get('/', shopMember('messages.view'), validate(listSchema, 'query'), async (req, res) => {
  const { status, q } = req.validatedQuery
  const where = {
    shopId: req.shop.id,
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
            { email: { contains: q, mode: 'insensitive' } },
            { message: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [messages, grouped] = await Promise.all([
    prisma.contactMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.contactMessage.groupBy({
      by: ['status'],
      where: { shopId: req.shop.id },
      _count: { _all: true },
    }),
  ])

  const counts = Object.fromEntries(STATUSES.map((key) => [key, 0]))
  for (const row of grouped) counts[row.status] = row._count._all
  counts.ALL = STATUSES.reduce((total, key) => total + counts[key], 0)

  res.json({ data: { messages: messages.map(serializeMessage), counts } })
})

router.patch('/:id', shopMember('messages.manage'), validate(updateSchema), async (req, res) => {
  const current = await prisma.contactMessage.findFirst({
    where: { id: req.params.id, shopId: req.shop.id },
  })
  if (!current) throw ApiError.notFound('That note is no longer in the inbox.')

  const { status, adminNote } = req.body
  const message = await prisma.contactMessage.update({
    where: { id: current.id },
    data: {
      ...(status !== undefined
        ? {
            status,
            handledAt:
              status === 'REPLIED'
                ? current.handledAt ?? new Date()
                : status === 'NEW'
                  ? null
                  : current.handledAt,
          }
        : {}),
      ...(adminNote !== undefined ? { adminNote: adminNote || null } : {}),
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action: 'contact_message.updated',
      entity: 'contact_message',
      entityId: message.id,
      metadata: { status: message.status, noteChanged: adminNote !== undefined },
      ip: req.ip,
    },
  })

  res.json({ data: { message: serializeMessage(message) } })
})

export default router
