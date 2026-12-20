import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { todayISO } from '../../lib/dates.js'
import { validate } from '../../lib/validation.js'
import { shopMember } from '../../middleware/tenant.js'
import { emitKitchenUpdate } from '../../lib/realtime.js'
import {
  consumeOrderIngredients,
  getKitchenIngredientReadiness,
  inventorySettings,
} from '../inventory/service.js'
import {
  notifyInventoryLevels,
  notifyOrderStatusChanged,
} from '../notifications/events.js'
import {
  ACTIVE_KITCHEN_ORDER_STATUSES,
  KITCHEN_PRIORITIES,
  KITCHEN_STATUS_FLOW,
  buildKitchenBoard,
  canAdvanceKitchenStatus,
  orderStatusForKitchenStatus,
  serializeKitchenOrder,
} from './service.js'

const router = Router()

const kitchenInclude = {
  items: { orderBy: { createdAt: 'asc' } },
  pickupWindow: true,
}

const updateSchema = z
  .object({
    kitchenStatus: z.enum(KITCHEN_STATUS_FLOW).optional(),
    priority: z.enum(KITCHEN_PRIORITIES).optional(),
    ingredientsChecked: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Choose at least one kitchen update.',
  })

router.get('/', shopMember('kitchen.view'), async (req, res) => {
  const orders = await prisma.order.findMany({
    where: {
      shopId: req.shop.id,
      status: { in: ACTIVE_KITCHEN_ORDER_STATUSES },
      OR: [{ pickupDate: { not: null } }, { deliveryDate: { not: null } }],
    },
    include: kitchenInclude,
    orderBy: { placedAt: 'asc' },
    take: 300,
  })

  const readiness = await getKitchenIngredientReadiness(req.shop.id, orders)

  res.json({
    data: buildKitchenBoard(orders, todayISO(req.shop.timezone), readiness),
  })
})

router.patch(
  '/orders/:code',
  shopMember('kitchen.update'),
  validate(updateSchema),
  async (req, res) => {
    const body = req.body
    const now = new Date()

    const { order, changed, inventory, orderStatus } = await prisma.$transaction(async (tx) => {
      const current = await tx.order.findFirst({
        where: { shopId: req.shop.id, code: req.params.code.toUpperCase() },
        include: kitchenInclude,
      })
      if (!current) throw ApiError.notFound('ORDER_NOT_FOUND', 'That order does not exist.')
      if (!ACTIVE_KITCHEN_ORDER_STATUSES.includes(current.status)) {
        throw ApiError.conflict(
          'ORDER_NOT_IN_KITCHEN',
          'Only confirmed orders in production can be updated from the kitchen board.',
        )
      }

      if (
        body.kitchenStatus &&
        body.kitchenStatus !== current.kitchenStatus &&
        !canAdvanceKitchenStatus(current.kitchenStatus, body.kitchenStatus)
      ) {
        throw ApiError.conflict(
          'KITCHEN_STATUS_BACKWARDS',
          'Preparation can only move forward from its current step.',
        )
      }

      const nextKitchenStatus = body.kitchenStatus ?? current.kitchenStatus
      const nextOrderStatus = orderStatusForKitchenStatus(nextKitchenStatus)
      const statusChanged = nextOrderStatus && nextOrderStatus !== current.status
      const data = {}

      if (body.kitchenStatus && body.kitchenStatus !== current.kitchenStatus) {
        data.kitchenStatus = body.kitchenStatus
        if (body.kitchenStatus === 'PREPARING' && !current.kitchenStartedAt) {
          data.kitchenStartedAt = now
        }
        if (body.kitchenStatus === 'DECORATING' && !current.decoratingStartedAt) {
          data.decoratingStartedAt = now
        }
        if (body.kitchenStatus === 'QUALITY_CHECK' && !current.qualityCheckedAt) {
          data.qualityCheckedAt = now
        }
        if (body.kitchenStatus === 'READY' && !current.kitchenReadyAt) {
          data.kitchenReadyAt = now
        }
      }

      if (statusChanged) data.status = nextOrderStatus
      if (body.priority !== undefined) data.kitchenPriority = body.priority
      if (body.ingredientsChecked !== undefined) {
        data.ingredientsChecked = body.ingredientsChecked
      }

      if (Object.keys(data).length === 0) {
        return { order: current, changed: false, inventory: null, orderStatus: null }
      }

      let inventory = null
      const startsPreparation =
        body.kitchenStatus &&
        body.kitchenStatus !== current.kitchenStatus &&
        ['PREPARING', 'DECORATING', 'QUALITY_CHECK', 'READY'].includes(body.kitchenStatus)

      if (startsPreparation && inventorySettings(req.shop).autoDeductOnPreparation) {
        inventory = await consumeOrderIngredients(tx, req.shop, current.id, req.user.id)
      }

      const updated = await tx.order.update({
        where: { id: current.id },
        data,
        include: kitchenInclude,
      })

      if (statusChanged) {
        const kitchenLabel = nextKitchenStatus.toLowerCase().replaceAll('_', ' ')
        await tx.orderStatusHistory.create({
          data: {
            orderId: current.id,
            status: nextOrderStatus,
            note: `Kitchen moved the order to ${kitchenLabel}.`,
            changedByUserId: req.user.id,
          },
        })
      }

      const action =
        body.kitchenStatus && body.kitchenStatus !== current.kitchenStatus
          ? 'kitchen.status_changed'
          : body.priority !== undefined
            ? 'kitchen.priority_changed'
            : 'kitchen.ingredients_checked'

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.id,
          shopId: req.shop.id,
          action,
          entity: 'order',
          entityId: current.id,
          metadata: {
            orderCode: current.code,
            from: current.kitchenStatus,
            to: updated.kitchenStatus,
            priority: updated.kitchenPriority,
            ingredientsChecked: updated.ingredientsChecked,
          },
          ip: req.ip,
        },
      })

      return {
        order: updated,
        changed: true,
        inventory,
        orderStatus: statusChanged ? nextOrderStatus : null,
      }
    })

    if (changed) {
      emitKitchenUpdate(req.shop.id, {
        reason: 'kitchen.updated',
        orderCode: order.code,
        kitchenStatus: order.kitchenStatus,
      })
    }
    if (orderStatus) {
      await notifyOrderStatusChanged(req.shop, order.code, orderStatus).catch(() => {
      })
    }
    if (inventory?.ingredientIds?.length) {
      await notifyInventoryLevels(req.shop, inventory.ingredientIds).catch(() => {
      })
    }

    res.json({ data: { order: serializeKitchenOrder(order), inventory } })
  },
)

export default router
