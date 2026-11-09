import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, isoToDate, todayISO, weekdayISO } from '../../lib/dates.js'
import { makeOrderCode, makePaymentReference } from '../../lib/identifiers.js'
import { serializeOrder } from '../../lib/serializers.js'
import { buildUpiUri } from '../../lib/upi.js'
import { calculateCart } from './pricing.js'

const productInclude = {
  images: { orderBy: { position: 'asc' }, take: 1 },
  options: {
    orderBy: { position: 'asc' },
    include: { values: { orderBy: { position: 'asc' } } },
  },
}

const orderInclude = {
  items: true,
  payments: true,
  statusHistory: { orderBy: { createdAt: 'asc' } },
  pickupWindow: true,
}

async function loadPricingContext(client, shop, payload) {
  const productIds = [...new Set(payload.items.map((item) => item.productId))]
  const products = await client.product.findMany({
    where: { shopId: shop.id, id: { in: productIds }, status: 'ACTIVE' },
    include: productInclude,
  })

  const coupon = payload.couponCode
    ? await client.coupon.findUnique({
        where: { shopId_code: { shopId: shop.id, code: payload.couponCode } },
      })
    : null

  return calculateCart({ shop, products, items: payload.items, coupon })
}

export async function calculateCheckout(shop, payload) {
  const result = await loadPricingContext(prisma, shop, payload)
  return {
    items: result.lines,
    totals: result.totals,
    coupon: result.coupon,
    paymentOptions: {
      allowFullPayment: shop.allowFullPayment,
      advancePaise: result.totals.advancePaise,
      fullAmountPaise: result.totals.totalPaise,
    },
  }
}

function validatePickup(shop, pickup) {
  const today = todayISO(shop.timezone)
  const earliest = addDaysISO(today, shop.preparationLeadDays)
  const latest = addDaysISO(today, shop.maxAdvanceDays)

  if (pickup.date < earliest) {
    throw ApiError.badRequest(
      'PICKUP_TOO_SOON',
      `The earliest pickup date is ${earliest} (${shop.preparationLeadDays} days' notice).`,
    )
  }
  if (pickup.date > latest) {
    throw ApiError.badRequest(
      'PICKUP_TOO_FAR',
      `Pickup can be booked up to ${shop.maxAdvanceDays} days ahead.`,
    )
  }
  if (weekdayISO(pickup.date) === 1) {
    throw ApiError.badRequest('PICKUP_CLOSED', 'The studio is closed on Mondays.')
  }
}

export async function placeOrder(shop, payload) {
  if (payload.paymentChoice === 'FULL' && !shop.allowFullPayment) {
    throw ApiError.badRequest('FULL_PAYMENT_DISABLED', 'This bakery requires the advance payment option.')
  }

  validatePickup(shop, payload.pickup)

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const pricing = await loadPricingContext(tx, shop, payload)
          const pickupDate = isoToDate(payload.pickup.date)

          const window = await tx.pickupWindow.findFirst({
            where: { id: payload.pickup.windowId, shopId: shop.id, isActive: true },
          })
          if (!window) {
            throw ApiError.badRequest('PICKUP_WINDOW_NOT_FOUND', 'That pickup window is not available.')
          }

          const reservedCount = await tx.pickupReservation.count({
            where: {
              shopId: shop.id,
              pickupDate,
              windowId: window.id,
              status: { in: ['RESERVED', 'CONFIRMED'] },
            },
          })
          if (reservedCount >= window.capacity) {
            throw ApiError.conflict(
              'PICKUP_FULL',
              'That pickup window has just filled. Please choose another.',
            )
          }

          const phone = payload.customer.phone
          const customer = await tx.customerProfile.upsert({
            where: { shopId_phone: { shopId: shop.id, phone } },
            create: {
              shopId: shop.id,
              name: payload.customer.name,
              phone,
              email: payload.customer.email || null,
            },
            update: {
              name: payload.customer.name,
              ...(payload.customer.email ? { email: payload.customer.email } : {}),
            },
          })

          const paymentKind = payload.paymentChoice === 'FULL' ? 'FULL' : 'ADVANCE'
          const paymentAmount =
            paymentKind === 'FULL' ? pricing.totals.totalPaise : pricing.totals.advancePaise
          const paymentReference = makePaymentReference()

          const order = await tx.order.create({
            data: {
              code: makeOrderCode(),
              shopId: shop.id,
              customerId: customer.id,
              customerName: payload.customer.name,
              customerPhone: phone,
              customerEmail: payload.customer.email || null,
              status: 'PAYMENT_REVIEW',
              paymentStatus: 'PENDING',
              fulfilment: 'PICKUP',
              subtotalPaise: pricing.totals.subtotalPaise,
              discountPaise: pricing.totals.discountPaise,
              deliveryFeePaise: 0,
              totalPaise: pricing.totals.totalPaise,
              advancePaise: pricing.totals.advancePaise,
              paidPaise: 0,
              balancePaise: pricing.totals.totalPaise,
              couponId: pricing.coupon?.id ?? null,
              couponCode: pricing.coupon?.code ?? null,
              notes: payload.notes || null,
              pickupDate,
              pickupWindowId: window.id,
              pickupInstructions: payload.pickup.instructions || null,
              items: {
                create: pricing.lines.map((line) => ({
                  productId: line.productId,
                  name: line.name,
                  slug: line.slug,
                  imageUrl: line.imageUrl,
                  optionsSnapshot: line.optionsSnapshot,
                  quantity: line.quantity,
                  unitPricePaise: line.unitPricePaise,
                  totalPaise: line.totalPaise,
                  message: line.message,
                  notes: line.notes,
                })),
              },
              payments: {
                create: {
                  kind: paymentKind,
                  method: 'UPI',
                  amountPaise: paymentAmount,
                  status: 'PENDING',
                  reference: paymentReference,
                },
              },
              statusHistory: {
                create: {
                  status: 'PAYMENT_REVIEW',
                  note: 'Order placed. Payment proof is awaited.',
                },
              },
            },
            include: orderInclude,
          })

          await tx.pickupReservation.create({
            data: {
              shopId: shop.id,
              pickupDate,
              windowId: window.id,
              orderId: order.id,
              status: 'RESERVED',
            },
          })

          if (pricing.coupon) {
            await tx.coupon.update({
              where: { id: pricing.coupon.id },
              data: { usedCount: { increment: 1 } },
            })
          }

          const upiUri = buildUpiUri({
            upiId: shop.upiId,
            payeeName: shop.upiName || shop.name,
            amountPaise: paymentAmount,
            note: `${shop.name} ${order.code}`,
            reference: paymentReference,
          })

          return {
            order: serializeOrder(order),
            payment: {
              reference: paymentReference,
              kind: paymentKind,
              amountPaise: paymentAmount,
              upiUri,
            },
          }
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 10000 },
      )
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        const codeCollision =
          error.code === 'P2002' &&
          Array.isArray(error.meta?.target) &&
          error.meta.target.includes('code')
        if (error.code === 'P2034' || codeCollision) continue
      }
      throw error
    }
  }

  throw ApiError.conflict(
    'CHECKOUT_BUSY',
    'That pickup window is in high demand. Please try again.',
  )
}
