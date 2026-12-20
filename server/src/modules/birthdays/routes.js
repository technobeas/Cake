import { Router } from 'express'
import { z } from 'zod'
import { idSchema, validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import { prisma } from '../../db/prisma.js'
import { notifyCustomer } from '../notifications/service.js'
import { marketingNotificationCopy } from '../notifications/templates.js'
import { BIRTHDAY_CHANNELS } from './rules.js'
import {
  listBirthdayActivity,
  listBirthdays,
  prepareBirthdayCoupons,
  updateBirthdayGreeting,
} from './service.js'

const router = Router()

const listSchema = z.object({
  window: z.enum(['7', '15', '30']).default('7').transform((value) => Number(value)),
  q: z.string().trim().max(100).optional(),
  consent: z.enum(['ALL', 'READY', 'MISSING']).default('ALL'),
  status: z
    .enum(['ALL', 'NONE', 'PREPARED', 'SENT', 'REDEEMED', 'EXPIRED'])
    .default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

const activitySchema = z.object({
  status: z.enum(['ALL', 'PREPARED', 'SENT', 'REDEEMED', 'EXPIRED']).default('ALL'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

const prepareSchema = z.object({
  offerId: idSchema,
  customerIds: z.array(idSchema).min(1).max(500).optional(),
  windowDays: z.coerce.number().int().min(1).max(90).default(7),
  validBeforeDays: z.coerce.number().int().min(0).max(30).default(7),
  validAfterDays: z.coerce.number().int().min(0).max(30).default(7),
  channel: z.enum(BIRTHDAY_CHANNELS).default('WHATSAPP'),
  messageTemplate: z.string().trim().min(5).max(500).optional(),
})

const updateSchema = z.object({
  status: z.enum(['PREPARED', 'SENT']),
  channel: z.enum(BIRTHDAY_CHANNELS).optional(),
})

router.get(
  '/activity',
  shopMember('birthdays.view'),
  validate(activitySchema, 'query'),
  async (req, res) => {
    const result = await listBirthdayActivity(req.shop, req.validatedQuery)
    res.json({
      data: { greetings: result.greetings, summary: result.summary },
      meta: result.meta,
    })
  },
)

router.get('/', shopMember('birthdays.view'), validate(listSchema, 'query'), async (req, res) => {
  const result = await listBirthdays(req.shop, req.validatedQuery)
  res.json({
    data: {
      birthdays: result.birthdays,
      offers: result.offers,
      summary: result.summary,
      today: result.today,
      defaults: result.defaults,
    },
    meta: result.meta,
  })
})

router.post(
  '/prepare',
  shopMember('birthdays.manage'),
  validate(prepareSchema),
  async (req, res) => {
    const result = await prepareBirthdayCoupons(req.shop, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: result })
  },
)

router.patch(
  '/:id',
  shopMember('birthdays.manage'),
  validate(updateSchema),
  async (req, res) => {
    const greeting = await updateBirthdayGreeting(req.shop, req.params.id, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })

    if (req.body.status === 'SENT' && greeting.coupon?.code) {
      const copy = marketingNotificationCopy('BIRTHDAY_OFFER', {
        couponCode: greeting.coupon.code,
        body: `Happy birthday! ${greeting.coupon.offer}. Use code ${greeting.coupon.code}.`,
        link: '/shop',
      })
      await notifyCustomer(prisma, req.shop, {
        customerId: greeting.customer.id,
        type: 'BIRTHDAY_OFFER',
        ...copy,
        dedupeKey: `birthday-offer:${greeting.id}`,
      }).catch(() => {
      })
    }

    res.json({ data: { greeting } })
  },
)

export default router
