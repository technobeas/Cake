import { prisma } from '../db/prisma.js'
import { commissionAmount, commissionBase, resolveCommissionBps } from './billing.js'

const LIVE_STATUSES = ['TRIALING', 'ACTIVE', 'PAST_DUE']

/**
 * The commission rate that applies to an order is resolved when the order is
 * completed and then frozen on the ledger row. Later plan or shop edits never
 * rewrite an existing charge.
 */
export async function commissionContextFor(tx, shopId) {
  const client = tx ?? prisma
  const [shop, subscription] = await Promise.all([
    client.shop.findUnique({ where: { id: shopId }, select: { id: true, commissionBps: true } }),
    client.subscription.findFirst({
      where: { shopId, status: { in: LIVE_STATUSES } },
      orderBy: { createdAt: 'desc' },
      include: { plan: { select: { code: true, name: true, commissionBps: true } } },
    }),
  ])

  const resolved = resolveCommissionBps({
    shopBps: shop?.commissionBps ?? null,
    planBps: subscription?.plan?.commissionBps ?? null,
  })

  return {
    ...resolved,
    planCode: subscription?.plan?.code ?? null,
    planName: subscription?.plan?.name ?? null,
  }
}

export async function accrueOrderCommission(tx, order, { actorUserId = null, note = null } = {}) {
  if (!order?.id || !order?.shopId) return null

  const existing = await tx.commissionEntry.findUnique({
    where: { orderId_type: { orderId: order.id, type: 'CHARGE' } },
  })
  if (existing) return existing

  const context = await commissionContextFor(tx, order.shopId)
  const base = commissionBase(order)
  const amount = commissionAmount(base, context.rateBps)
  if (amount <= 0) return null

  const entry = await tx.commissionEntry.create({
    data: {
      shopId: order.shopId,
      orderId: order.id,
      orderCode: order.code,
      type: 'CHARGE',
      status: 'PENDING',
      basePaise: base,
      rateBps: context.rateBps,
      amountPaise: amount,
      earnedAt: order.completedAt ?? new Date(),
      note,
      createdByUserId: actorUserId,
    },
  })

  await tx.auditLog.create({
    data: {
      actorUserId,
      shopId: order.shopId,
      action: 'billing.commission_accrued',
      entity: 'commission_entry',
      entityId: entry.id,
      metadata: {
        orderCode: order.code,
        basePaise: base,
        rateBps: context.rateBps,
        rateSource: context.source,
        planCode: context.planCode,
        amountPaise: amount,
      },
    },
  })

  return entry
}

/**
 * Refunds and cancellations append a negative reversal instead of deleting or
 * editing the original charge. A reversal stays pending until it is netted in a
 * settlement, so a refund of already-collected commission becomes platform debt
 * to the bakery rather than a silent write-off.
 */
export async function reverseOrderCommission(
  tx,
  order,
  { actorUserId = null, reason = null, ip = null } = {},
) {
  if (!order?.id || !order?.shopId) return null

  const charge = await tx.commissionEntry.findUnique({
    where: { orderId_type: { orderId: order.id, type: 'CHARGE' } },
  })
  if (!charge) return null

  const existing = await tx.commissionEntry.findUnique({
    where: { reversesEntryId: charge.id },
  })
  if (existing) return existing

  const reversal = await tx.commissionEntry.create({
    data: {
      shopId: order.shopId,
      orderId: order.id,
      orderCode: order.code,
      type: 'REVERSAL',
      status: 'PENDING',
      basePaise: charge.basePaise,
      rateBps: charge.rateBps,
      amountPaise: -charge.amountPaise,
      reversesEntryId: charge.id,
      note: reason,
      createdByUserId: actorUserId,
    },
  })

  await tx.auditLog.create({
    data: {
      actorUserId,
      shopId: order.shopId,
      action: 'billing.commission_reversed',
      entity: 'commission_entry',
      entityId: reversal.id,
      metadata: {
        orderCode: order.code,
        chargeId: charge.id,
        amountPaise: reversal.amountPaise,
        reason,
        chargeStatus: charge.status,
      },
      ip,
    },
  })

  return reversal
}
