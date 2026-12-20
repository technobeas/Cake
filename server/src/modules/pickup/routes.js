import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { dateOnlySchema, validate } from '../../lib/validation.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import {
  addBlockedDate,
  createPickupWindow,
  deletePickupWindow,
  getPickupDate,
  listBlockedDates,
  listPickupWindows,
  pickupCalendar,
  removeBlockedDate,
  savePickupDate,
  updatePickupPolicy,
  updatePickupWindow,
} from './adminService.js'

const router = Router()
router.use(requireAuth)

const windowBaseSchema = z.object({
  label: z.string().trim().min(2).max(40),
  startMinute: z.coerce.number().int().min(0).max(1439),
  endMinute: z.coerce.number().int().min(1).max(1440),
  capacity: z.coerce.number().int().min(1).max(200).default(4),
  isActive: z.boolean().default(true),
  position: z.coerce.number().int().min(0).max(999).optional(),
  deliveryCapacity: z.coerce.number().int().min(0).max(200).default(2),
  deliveryEnabled: z.boolean().default(true),
})

const windowUpdateSchema = z.object({
  label: z.string().trim().min(2).max(40).optional(),
  startMinute: z.coerce.number().int().min(0).max(1439).optional(),
  endMinute: z.coerce.number().int().min(1).max(1440).optional(),
  capacity: z.coerce.number().int().min(1).max(200).optional(),
  isActive: z.boolean().optional(),
  position: z.coerce.number().int().min(0).max(999).optional(),
  deliveryCapacity: z.coerce.number().int().min(0).max(200).optional(),
  deliveryEnabled: z.boolean().optional(),
})

const dateSaveSchema = z.object({
  slots: z
    .array(
      z.object({
        windowId: z.string().trim().min(1).max(64),
        capacity: z
          .union([z.coerce.number().int().min(1).max(200), z.null(), z.literal('')])
          .optional()
          .transform((value) => (value === '' || value === undefined ? null : value)),
        isActive: z.boolean().default(true),
      }),
    )
    .min(1)
    .max(50),
})

const calendarSchema = z.object({
  view: z.enum(['day', 'week', 'month']).default('week'),
  date: dateOnlySchema.optional(),
})

const blockedDateSchema = z.object({
  date: dateOnlySchema,
  label: z.string().trim().max(80).optional(),
})

const policySchema = z.object({
  pickupHoldMinutes: z.coerce.number().int().min(5).max(1440),
  pickupDailyCapacity: z
    .union([z.coerce.number().int().min(1).max(500), z.null(), z.literal('')])
    .optional()
    .transform((value) => (value === '' || value === undefined ? null : value)),
  deliveryDailyCapacity: z
    .union([z.coerce.number().int().min(1).max(500), z.null(), z.literal('')])
    .optional()
    .transform((value) => (value === '' || value === undefined ? null : value)),
})

async function audit(req, action, entity, entityId, metadata) {
  await prisma.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action,
      entity,
      entityId,
      metadata,
      ip: req.ip,
    },
  })
}

router.get('/windows', shopMember('pickup.view'), async (req, res) => {
  res.json({ data: await listPickupWindows(req.shop) })
})

router.post(
  '/windows',
  shopMember('pickup.manage'),
  validate(windowBaseSchema),
  async (req, res) => {
    const window = await createPickupWindow(req.shop, req.body)
    await audit(req, 'pickup.window_created', 'pickup_window', window.id, {
      label: window.label,
      capacity: window.capacity,
    })
    res.status(201).json({ data: { window } })
  },
)

router.patch(
  '/windows/:id',
  shopMember('pickup.manage'),
  validate(windowUpdateSchema),
  async (req, res) => {
    const window = await updatePickupWindow(req.shop, req.params.id, req.body)
    await audit(req, 'pickup.window_updated', 'pickup_window', window.id, {
      label: window.label,
      capacity: window.capacity,
      isActive: window.isActive,
    })
    res.json({ data: { window } })
  },
)

router.delete('/windows/:id', shopMember('pickup.manage'), async (req, res) => {
  const result = await deletePickupWindow(req.shop, req.params.id)
  await audit(req, 'pickup.window_deleted', 'pickup_window', result.id, result)
  res.status(204).end()
})

router.get('/dates/:date', shopMember('pickup.view'), async (req, res) => {
  res.json({ data: await getPickupDate(req.shop, req.params.date) })
})

router.put(
  '/dates/:date',
  shopMember('pickup.manage'),
  validate(dateSaveSchema),
  async (req, res) => {
    const day = await savePickupDate(req.shop, req.params.date, req.body.slots)
    await audit(req, 'pickup.date_updated', 'pickup_date', req.params.date, {
      date: req.params.date,
      slots: req.body.slots.map((slot) => ({
        windowId: slot.windowId,
        capacity: slot.capacity,
        isActive: slot.isActive,
      })),
    })
    res.json({ data: day })
  },
)

router.get('/policy', shopMember('pickup.view'), async (req, res) => {
  const windows = await listPickupWindows(req.shop)
  res.json({ data: windows.summary })
})

router.patch('/policy', shopMember('pickup.manage'), validate(policySchema), async (req, res) => {
  const policy = await updatePickupPolicy(req.shop, req.body)
  await audit(req, 'pickup.policy_updated', 'shop', req.shop.id, policy)
  res.json({ data: policy })
})

router.get('/blocked-dates', shopMember('pickup.view'), async (req, res) => {
  const from = typeof req.query.from === 'string' ? req.query.from : undefined
  res.json({ data: { dates: await listBlockedDates(req.shop, { from }) } })
})

router.post(
  '/blocked-dates',
  shopMember('pickup.manage'),
  validate(blockedDateSchema),
  async (req, res) => {
    const holiday = await addBlockedDate(req.shop, req.body)
    await audit(req, 'pickup.date_blocked', 'shop_holiday', holiday.id, holiday)
    res.status(201).json({ data: { date: holiday } })
  },
)

router.delete('/blocked-dates/:id', shopMember('pickup.manage'), async (req, res) => {
  const holiday = await removeBlockedDate(req.shop, req.params.id)
  await audit(req, 'pickup.date_unblocked', 'shop_holiday', holiday.id, holiday)
  res.status(204).end()
})

router.get('/calendar', shopMember('pickup.view'), validate(calendarSchema, 'query'), async (req, res) => {
  res.json({
    data: await pickupCalendar(req.shop, {
      view: req.validatedQuery.view,
      date: req.validatedQuery.date,
    }),
  })
})

export default router
