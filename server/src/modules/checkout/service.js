import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, isoToDate, todayISO } from '../../lib/dates.js'
import {
  assertShopOpen,
  holidayDateSet,
  shopAcceptsFulfilment,
} from '../../lib/shopSchedule.js'
import {
  assertFeature,
  assertLimit,
  getShopEntitlements,
  getShopUsage,
  hasFeature,
} from '../../lib/entitlements.js'
import { makeOrderCode, makePaymentReference } from '../../lib/identifiers.js'
import { leadDaysForHours } from '../../lib/preparation.js'
import { serializeOrder } from '../../lib/serializers.js'
import { buildUpiUri } from '../../lib/upi.js'
import {
  assertDeliveryCapacity,
  createDeliveryReservation,
  deliveryEtaLabel,
  deliverySummary,
  findDeliveryZone,
  getDeliveryDays,
  isValidPincode,
  normalizePincode,
} from '../delivery/service.js'
import { quoteRedemption, redeemForOrder } from '../customers/loyalty.js'
import { assertPickupCapacity, createPickupReservation } from '../pickup/service.js'
import { CANCELLED_STATUSES } from '../coupons/rules.js'
import { applyDeliveryFee, applyLoyaltyDiscount, calculateCart } from './pricing.js'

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

async function loadPricingContext(
  client,
  shop,
  payload,
  customer = null,
  phone = null,
  entitlements = null,
) {
  const productIds = [...new Set(payload.items.map((item) => item.productId))]
  const products = await client.product.findMany({
    where: { shopId: shop.id, id: { in: productIds }, status: 'ACTIVE' },
    include: productInclude,
  })

  let coupon = null
  let couponContext = {}
  if (payload.couponCode) {
    if (entitlements) assertFeature(entitlements, 'coupons')
    coupon = await client.coupon.findUnique({
      where: { shopId_code: { shopId: shop.id, code: payload.couponCode } },
    })
    if (!coupon) {
      throw ApiError.badRequest('COUPON_NOT_FOUND', 'That coupon code is not valid. Check the code and try again.')
    }

    if (coupon) {
      const profile =
        customer ??
        (phone
          ? await client.customerProfile.findUnique({
              where: { shopId_phone: { shopId: shop.id, phone } },
            })
          : null)

      if (profile) {
        const [orderCount, redemptionCount] = await Promise.all([
          client.order.count({ where: { shopId: shop.id, customerId: profile.id } }),
          client.order.count({
            where: {
              shopId: shop.id,
              customerId: profile.id,
              couponId: coupon.id,
              status: { notIn: CANCELLED_STATUSES },
            },
          }),
        ])
        couponContext = { customer: profile, orderCount, redemptionCount, shop }
      }
    }
  }

  return calculateCart({ shop, products, items: payload.items, coupon, couponContext })
}

export async function calculateCheckout(shop, payload, customer = null) {
  if (!shopAcceptsFulfilment(shop, payload.fulfilment)) {
    throw ApiError.badRequest(
      'FULFILMENT_DISABLED',
      payload.fulfilment === 'DELIVERY'
        ? 'This bakery is pickup only right now.'
        : 'This bakery is delivery only right now.',
    )
  }

  const entitlements = await getShopEntitlements(shop.id)
  const result = await loadPricingContext(
    prisma,
    shop,
    payload,
    customer,
    null,
    entitlements,
  )
  const merchandisePaise = result.totals.subtotalPaise - result.totals.discountPaise
  let totals = result.totals
  let delivery = null

  if (payload.fulfilment === 'DELIVERY') {
    const pincode = normalizePincode(payload.pincode)
    if (!isValidPincode(pincode)) {
      delivery = {
        serviceable: false,
        available: false,
        code: 'DELIVERY_PINCODE_INVALID',
        message: 'Enter a valid 6-digit PIN code.',
        days: [],
      }
    } else {
      const zone = await findDeliveryZone(shop.id, pincode)
      if (!zone) {
        delivery = {
          serviceable: false,
          available: false,
          code: 'DELIVERY_UNAVAILABLE',
          message: `We do not deliver to ${pincode} yet. Pickup from the studio is always available.`,
          days: [],
        }
      } else {
        delivery = deliverySummary(zone, merchandisePaise)
        delivery.days = await getDeliveryDays(shop, zone, 10, prisma, result.preparationHours)
        delivery.noticeHours = Math.max(
          shop.preparationLeadDays * 24,
          zone.preparationLeadDays * 24,
          result.preparationHours,
        )
        totals = applyDeliveryFee(totals, delivery.feePaise, shop)
      }
    }
  }

  const loyaltyEnabled = hasFeature(entitlements, 'loyalty')
  const loyalty = loyaltyEnabled
    ? await quoteRedemption(prisma, {
        shop,
        customer,
        points: payload.redeemPoints,
        merchandisePaise,
      })
    : { availablePoints: 0, points: 0, discountPaise: 0, config: null }
  if (loyalty.discountPaise > 0) {
    totals = applyLoyaltyDiscount(totals, shop, loyalty.discountPaise)
  }

  const minimumOrderPaise = shop.minimumOrderPaise ?? 0
  return {
    items: result.lines,
    preparationHours: result.preparationHours,
    totals,
    coupon: result.coupon,
    delivery,
    minimumOrder: {
      requiredPaise: minimumOrderPaise,
      met: totals.subtotalPaise >= minimumOrderPaise,
      shortfallPaise: Math.max(0, minimumOrderPaise - totals.subtotalPaise),
    },
    loyalty: {
      enabled: loyaltyEnabled,
      signedIn: Boolean(customer),
      availablePoints: loyalty.availablePoints,
      points: loyalty.points,
      discountPaise: loyalty.discountPaise,
      config: loyalty.config,
    },
    paymentOptions: {
      allowFullPayment: shop.allowFullPayment,
      advancePaise: totals.advancePaise,
      fullAmountPaise: totals.totalPaise,
    },
  }
}

export async function createPaymentIntent(shop, payload, customer = null) {
  const entitlements = await getShopEntitlements(shop.id)
  assertFeature(entitlements, 'online_orders')
  if (payload.couponCode) assertFeature(entitlements, 'coupons')
  if (payload.redeemPoints > 0) assertFeature(entitlements, 'loyalty')

  const usage = await getShopUsage(shop.id)
  assertLimit(
    entitlements,
    'monthly_orders',
    usage.monthlyOrders,
    'This bakery is not accepting new orders right now. Please contact the bakery directly and try again later.',
  )

  if (payload.paymentChoice === 'FULL' && !shop.allowFullPayment) {
    throw ApiError.badRequest('FULL_PAYMENT_DISABLED', 'This bakery requires the advance payment option.')
  }
  if (!shop.upiId) {
    throw ApiError.badRequest(
      'UPI_NOT_CONFIGURED',
      'This bakery has not added a UPI ID for payments yet. Please contact the bakery directly.',
    )
  }

  const quote = await calculateCheckout(shop, payload, customer)
  const kind = payload.paymentChoice === 'FULL' ? 'FULL' : 'ADVANCE'
  const amountPaise = kind === 'FULL' ? quote.totals.totalPaise : quote.totals.advancePaise
  if (amountPaise <= 0) {
    throw ApiError.badRequest('PAYMENT_NOT_REQUIRED', 'There is no amount to pay for this order.')
  }

  const reference = makePaymentReference()
  const upiUri = buildUpiUri({
    upiId: shop.upiId,
    payeeName: shop.upiName || shop.name,
    amountPaise,
    note: `${shop.name} order payment`,
    reference,
  })

  return {
    reference,
    kind,
    amountPaise,
    status: 'PENDING',
    upiUri,
    totals: quote.totals,
  }
}

async function validatePickup(shop, pickup, preparationHours = 0) {
  const today = todayISO(shop.timezone)
  const leadDays = Math.max(shop.preparationLeadDays, leadDaysForHours(preparationHours))
  const noticeHours = Math.max(shop.preparationLeadDays * 24, preparationHours)
  const earliest = addDaysISO(today, leadDays)
  const latest = addDaysISO(today, shop.maxAdvanceDays)
  const holidays = await holidayDateSet(shop.id, earliest, latest)

  if (pickup.date < earliest) {
    throw ApiError.badRequest(
      'PICKUP_TOO_SOON',
      `The earliest pickup date is ${earliest} (${noticeHours} hours' notice for the cakes in your bag).`,
    )
  }
  if (pickup.date > latest) {
    throw ApiError.badRequest(
      'PICKUP_TOO_FAR',
      `Pickup can be booked up to ${shop.maxAdvanceDays} days ahead.`,
    )
  }
  assertShopOpen(shop, pickup.date, holidays, {
    code: 'PICKUP_CLOSED',
    label: 'Pickup',
  })
}

async function validateDeliverySchedule(shop, zone, delivery, preparationHours = 0) {
  const today = todayISO(shop.timezone)
  const leadDays = Math.max(
    shop.preparationLeadDays,
    zone.preparationLeadDays,
    leadDaysForHours(preparationHours),
  )
  const noticeHours = Math.max(
    shop.preparationLeadDays * 24,
    zone.preparationLeadDays * 24,
    preparationHours,
  )
  const earliest = addDaysISO(today, leadDays)
  const latest = addDaysISO(today, shop.maxAdvanceDays)
  const holidays = await holidayDateSet(shop.id, earliest, latest)

  if (delivery.date < earliest) {
    throw ApiError.badRequest(
      'DELIVERY_TOO_SOON',
      `The earliest delivery date for ${zone.area} is ${earliest} (${noticeHours} hours' notice for the cakes in your bag).`,
    )
  }
  if (delivery.date > latest) {
    throw ApiError.badRequest(
      'DELIVERY_TOO_FAR',
      `Delivery can be booked up to ${shop.maxAdvanceDays} days ahead.`,
    )
  }
  assertShopOpen(shop, delivery.date, holidays, {
    code: 'DELIVERY_CLOSED',
    label: 'Delivery',
  })
}

export async function placeOrder(shop, payload, customer = null) {
  const entitlements = await getShopEntitlements(shop.id)
  assertFeature(entitlements, 'online_orders')
  if (payload.couponCode) assertFeature(entitlements, 'coupons')
  if (payload.redeemPoints > 0) assertFeature(entitlements, 'loyalty')

  const usage = await getShopUsage(shop.id)
  assertLimit(
    entitlements,
    'monthly_orders',
    usage.monthlyOrders,
    'This bakery is not accepting new orders right now. Please contact the bakery directly and try again later.',
  )
  if (!customer) {
    throw new ApiError(401, 'ACCOUNT_REQUIRED', 'Sign in with Google to place your order.')
  }

  if (payload.paymentChoice === 'FULL' && !shop.allowFullPayment) {
    throw ApiError.badRequest('FULL_PAYMENT_DISABLED', 'This bakery requires the advance payment option.')
  }

  const isDelivery = payload.fulfilment === 'DELIVERY'
  if (!shopAcceptsFulfilment(shop, payload.fulfilment)) {
    throw ApiError.badRequest(
      'FULFILMENT_DISABLED',
      isDelivery
        ? 'This bakery is pickup only right now.'
        : 'This bakery is delivery only right now.',
    )
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const pricing = await loadPricingContext(
            tx,
            shop,
            payload,
            customer,
            payload.customer?.phone ?? null,
            entitlements,
          )
          const merchandisePaise = pricing.totals.subtotalPaise - pricing.totals.discountPaise
          const minimumOrderPaise = shop.minimumOrderPaise ?? 0
          if (pricing.totals.subtotalPaise < minimumOrderPaise) {
            throw ApiError.badRequest(
              'MINIMUM_ORDER',
              `This bakery has a minimum order of ₹${Math.round(
                minimumOrderPaise / 100,
              ).toLocaleString('en-IN')} before delivery fees.`,
            )
          }
          let totals = pricing.totals
          let pickupDate = null
          let window = null
          let deliveryZone = null

          if (isDelivery) {
            const pincode = normalizePincode(payload.delivery?.address?.pincode)
            if (!isValidPincode(pincode)) {
              throw ApiError.badRequest('DELIVERY_PINCODE_INVALID', 'Enter a valid 6-digit PIN code.')
            }

            deliveryZone = await tx.deliveryZone.findFirst({
              where: { shopId: shop.id, pincode, isActive: true },
            })
            if (!deliveryZone) {
              throw ApiError.badRequest(
                'DELIVERY_UNAVAILABLE',
                `We do not deliver to ${pincode} yet. Please choose studio pickup.`,
              )
            }

            const summary = deliverySummary(deliveryZone, merchandisePaise)
            if (!summary.meetsMinimum) {
              throw ApiError.badRequest(
                'DELIVERY_MIN_ORDER',
                `Delivery to ${deliveryZone.area} requires an order of at least ₹${Math.round(
                  deliveryZone.minOrderPaise / 100,
                ).toLocaleString('en-IN')}.`,
              )
            }

            await validateDeliverySchedule(
              shop,
              deliveryZone,
              payload.delivery,
              pricing.preparationHours,
            )

            const deliverySlot = await assertDeliveryCapacity(tx, shop, {
              dateISO: payload.delivery.date,
              windowId: payload.delivery.windowId,
              lock: true,
            })
            window = deliverySlot.window

            totals = applyDeliveryFee(totals, summary.feePaise, shop)
          } else {
            await validatePickup(shop, payload.pickup, pricing.preparationHours)
            pickupDate = isoToDate(payload.pickup.date)
            const slot = await assertPickupCapacity(tx, shop, {
              dateISO: payload.pickup.date,
              windowId: payload.pickup.windowId,
              lock: true,
            })
            window = slot.window
          }

          const loyalty = hasFeature(entitlements, 'loyalty')
            ? await quoteRedemption(tx, {
                shop,
                customer,
                points: payload.redeemPoints,
                merchandisePaise,
              })
            : { availablePoints: 0, points: 0, discountPaise: 0, config: null }
          if (loyalty.discountPaise > 0) {
            totals = applyLoyaltyDiscount(totals, shop, loyalty.discountPaise)
          }

          const phone = payload.customer.phone
          let profile = customer
          if (customer) {
            const clash = await tx.customerProfile.findUnique({
              where: { shopId_phone: { shopId: shop.id, phone } },
            })
            if (clash && clash.id !== customer.id) {
              throw ApiError.conflict(
                'PHONE_IN_USE',
                'That mobile number is already linked to another customer account.',
              )
            }
            profile = await tx.customerProfile.update({
              where: { id: customer.id },
              data: {
                name: payload.customer.name,
                phone,
                ...(payload.customer.email ? { email: payload.customer.email } : {}),
              },
            })
          }

          const paymentKind = payload.paymentChoice === 'FULL' ? 'FULL' : 'ADVANCE'
          const paymentAmount = paymentKind === 'FULL' ? totals.totalPaise : totals.advancePaise
          if (
            payload.expectedAmountPaise != null &&
            payload.expectedAmountPaise !== paymentAmount
          ) {
            throw ApiError.conflict(
              'PAYMENT_AMOUNT_CHANGED',
              'The payable amount changed. Review the updated payment details and try again.',
            )
          }
          const hasProof = Boolean(payload.utr)
          if (payload.paymentReference) {
            const usedReference = await tx.payment.findFirst({
              where: { reference: payload.paymentReference },
              select: { id: true },
            })
            if (usedReference) {
              throw ApiError.conflict(
                'PAYMENT_REFERENCE_INVALID',
                'The payment reference is no longer valid. Refresh the payment step and try again.',
              )
            }
          }
          if (hasProof) {
            const duplicateUtr = await tx.payment.findFirst({
              where: { utr: payload.utr },
              select: { id: true },
            })
            if (duplicateUtr) {
              throw ApiError.conflict(
                'UTR_ALREADY_USED',
                'That UPI reference has already been submitted.',
              )
            }
          }
          const paymentReference = payload.paymentReference?.trim() || makePaymentReference()
          const deliveryAddress = isDelivery
            ? {
                name: payload.customer.name,
                phone,
                line1: payload.delivery.address.line1,
                line2: payload.delivery.address.line2 || null,
                area: payload.delivery.address.area,
                landmark: payload.delivery.address.landmark || null,
                city: payload.delivery.address.city,
                state: payload.delivery.address.state,
                pincode: normalizePincode(payload.delivery.address.pincode),
                mapUrl: payload.delivery.address.mapUrl || null,
                instructions: payload.delivery.address.instructions || null,
              }
            : null

          const order = await tx.order.create({
            data: {
              code: makeOrderCode(),
              shopId: shop.id,
              customerId: profile.id,
              customerName: payload.customer.name,
              customerPhone: phone,
              customerEmail: payload.customer.email || null,
              status: 'PAYMENT_REVIEW',
              paymentStatus: hasProof ? 'AWAITING_VERIFICATION' : 'PENDING',
              fulfilment: isDelivery ? 'DELIVERY' : 'PICKUP',
              subtotalPaise: totals.subtotalPaise,
              discountPaise: totals.discountPaise,
              deliveryFeePaise: totals.deliveryFeePaise,
              loyaltyDiscountPaise: loyalty.discountPaise,
              loyaltyPointsRedeemed: loyalty.points,
              totalPaise: totals.totalPaise,
              advancePaise: totals.advancePaise,
              paidPaise: 0,
              balancePaise: totals.totalPaise,
              couponId: pricing.coupon?.id ?? null,
              couponCode: pricing.coupon?.code ?? null,
              notes: payload.notes || null,
              pickupDate: isDelivery ? null : pickupDate,
              pickupWindowId: isDelivery ? null : window.id,
              pickupAddress: isDelivery ? null : payload.pickup.address || null,
              pickupInstructions: isDelivery ? null : payload.pickup.instructions || null,
              deliveryDate: isDelivery ? isoToDate(payload.delivery.date) : null,
              deliveryWindowId: isDelivery ? window.id : null,
              deliveryWindow: isDelivery ? window.label : null,
              deliveryAddress,
              deliveryEta: isDelivery ? deliveryEtaLabel(deliveryZone.etaMinutes) : null,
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
                  status: hasProof ? 'AWAITING_VERIFICATION' : 'PENDING',
                  reference: paymentReference,
                  utr: hasProof ? payload.utr : null,
                  submittedAt: new Date(),
                },
              },
              statusHistory: {
                create: {
                  status: 'PAYMENT_REVIEW',
                  note: hasProof
                    ? 'Order placed with payment reference. Awaiting studio verification.'
                    : 'Order placed. Payment proof is awaited.',
                },
              },
            },
            include: orderInclude,
          })

          if (isDelivery) {
            await createDeliveryReservation(tx, shop, {
              deliveryDate: isoToDate(payload.delivery.date),
              windowId: window.id,
              orderId: order.id,
            })
          } else {
            await createPickupReservation(tx, shop, {
              pickupDate,
              windowId: window.id,
              orderId: order.id,
            })
          }

          if (pricing.coupon) {
            await tx.coupon.update({
              where: { id: pricing.coupon.id },
              data: { usedCount: { increment: 1 } },
            })
          }

          if (loyalty.points > 0 && customer) {
            await redeemForOrder(tx, {
              shop,
              customer,
              order,
              points: loyalty.points,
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
              status: hasProof ? 'AWAITING_VERIFICATION' : 'PENDING',
              upiUri,
            },
            loyalty: {
              enabled: hasFeature(entitlements, 'loyalty'),
              points: loyalty.points,
              discountPaise: loyalty.discountPaise,
              availablePoints: Math.max(0, loyalty.availablePoints - loyalty.points),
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
