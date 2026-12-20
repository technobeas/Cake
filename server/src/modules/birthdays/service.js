import crypto from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import {
  addDaysISO,
  dateToISO,
  daysBetweenISO,
  isoToDate,
  nextBirthdayISO,
  todayISO,
} from '../../lib/dates.js'
import { couponDescription, couponStatus } from '../coupons/rules.js'
import { serializeAdminCoupon } from '../coupons/service.js'
import {
  BIRTHDAY_WINDOW_DAYS,
  DEFAULT_BIRTHDAY_MESSAGE,
  birthdayCouponCode,
  canSendBirthdayGreeting,
  renderBirthdayMessage,
} from './rules.js'

const CANCELLED = ['CANCELLED']
const REDEEMABLE = { notIn: CANCELLED }

function isoDate(iso, endOfDay = false) {
  const date = isoToDate(iso)
  if (!date) return null
  if (endOfDay) date.setUTCHours(23, 59, 59, 999)
  return date
}

function friendlyDate(iso) {
  if (!iso) return ''
  return new Date(`${iso}T00:00:00.000Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function greetingStatus(greeting, coupon, redemption, now = new Date()) {
  if (redemption) return 'REDEEMED'
  if (coupon?.endsAt && coupon.endsAt < now) return 'EXPIRED'
  return greeting.status
}

function greetingPayload(greeting, { coupon, redemption, now = new Date() }) {
  return {
    id: greeting.id,
    status: greetingStatus(greeting, coupon, redemption, now),
    channel: greeting.channel,
    message: greeting.message,
    birthdayDate: dateToISO(greeting.birthdayDate),
    sentAt: greeting.sentAt,
    createdAt: greeting.createdAt,
    coupon: coupon
      ? {
          id: coupon.id,
          code: coupon.code,
          label: coupon.label,
          offer: couponDescription(coupon),
          startsAt: coupon.startsAt ? dateToISO(coupon.startsAt) : null,
          endsAt: coupon.endsAt ? dateToISO(coupon.endsAt) : null,
          status: couponStatus(coupon, now),
        }
      : null,
    redemption: redemption
      ? {
          orderId: redemption.id,
          code: redemption.code,
          totalPaise: redemption.totalPaise,
          discountPaise: redemption.discountPaise,
          placedAt: redemption.placedAt,
        }
      : null,
  }
}

async function loadRedemptions(couponIds) {
  if (couponIds.length === 0) return new Map()
  const orders = await prisma.order.findMany({
    where: { couponId: { in: couponIds }, status: REDEEMABLE },
    select: {
      id: true,
      code: true,
      couponId: true,
      totalPaise: true,
      discountPaise: true,
      placedAt: true,
    },
    orderBy: { placedAt: 'desc' },
  })

  const byCoupon = new Map()
  for (const order of orders) {
    if (!byCoupon.has(order.couponId)) byCoupon.set(order.couponId, order)
  }
  return byCoupon
}

async function offerRows(shopId, now = new Date()) {
  const [templates, greetings, redeemedOrders] = await Promise.all([
    prisma.coupon.findMany({
      where: { shopId, birthdayTemplate: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.birthdayGreeting.findMany({
      where: { shopId, templateId: { not: null } },
      select: { templateId: true, couponId: true },
    }),
    prisma.order.findMany({
      where: { shopId, couponId: { not: null }, status: REDEEMABLE },
      select: { couponId: true },
    }),
  ])

  const issuedByTemplate = new Map()
  for (const greeting of greetings) {
    issuedByTemplate.set(
      greeting.templateId,
      (issuedByTemplate.get(greeting.templateId) ?? 0) + 1,
    )
  }

  const redeemedCoupons = new Set(redeemedOrders.map((order) => order.couponId))
  const redeemedByTemplate = new Map()
  for (const greeting of greetings) {
    if (!redeemedCoupons.has(greeting.couponId)) continue
    redeemedByTemplate.set(
      greeting.templateId,
      (redeemedByTemplate.get(greeting.templateId) ?? 0) + 1,
    )
  }

  return templates.map((template) => ({
    ...serializeAdminCoupon(template, now),
    issuedCount: issuedByTemplate.get(template.id) ?? 0,
    redeemedCount: redeemedByTemplate.get(template.id) ?? 0,
  }))
}

function buildBirthdayRows(profiles, greetings, redemptions, today, now) {
  const byOccurrence = new Map(
    greetings.map((greeting) => [
      `${greeting.customerId}|${dateToISO(greeting.birthdayDate)}`,
      greeting,
    ]),
  )

  return profiles
    .map((profile) => {
      const occurrence = nextBirthdayISO(profile.birthday, today)
      if (!occurrence) return null
      const daysUntil = daysBetweenISO(today, occurrence)
      const greeting = byOccurrence.get(`${profile.id}|${occurrence}`)

      return {
        customer: {
          id: profile.id,
          name: profile.name,
          phone: profile.phone,
          email: profile.email,
          birthday: dateToISO(profile.birthday),
          createdAt: profile.createdAt,
          consent: {
            marketing: Boolean(profile.marketingConsent),
            birthday: Boolean(profile.birthdayConsent),
            push: Boolean(profile.pushConsent),
          },
        },
        birthday: {
          date: occurrence,
          daysUntil,
          isToday: daysUntil === 0,
        },
        greeting: greeting
          ? greetingPayload(greeting, {
              coupon: greeting.coupon,
              redemption: redemptions.get(greeting.couponId),
              now,
            })
          : null,
      }
    })
    .filter(Boolean)
    .sort((left, right) => {
      if (left.birthday.daysUntil !== right.birthday.daysUntil) {
        return left.birthday.daysUntil - right.birthday.daysUntil
      }
      return left.customer.name.localeCompare(right.customer.name)
    })
}

function summariseBirthdays(rows) {
  const consenting = rows.filter((row) => row.customer.consent.birthday)
  const within = (days, source = consenting) =>
    source.filter((row) => row.birthday.daysUntil <= days).length
  const upcoming = rows.filter((row) => row.birthday.daysUntil <= 30)
  const countStatus = (status) =>
    upcoming.filter((row) => row.greeting?.status === status).length

  return {
    today: within(0),
    next7: within(7),
    next15: within(15),
    next30: within(30),
    consentReady: consenting.filter((row) => row.birthday.daysUntil <= 30).length,
    consentMissing: upcoming.filter((row) => !row.customer.consent.birthday).length,
    prepared: countStatus('PREPARED'),
    sent: countStatus('SENT'),
    redeemed: countStatus('REDEEMED'),
    expired: countStatus('EXPIRED'),
  }
}

export async function listBirthdays(shop, query, now = new Date()) {
  const today = todayISO(shop.timezone)
  const [profiles, greetings, offers] = await Promise.all([
    prisma.customerProfile.findMany({
      where: {
        shopId: shop.id,
        birthday: { not: null },
        deletionRequestedAt: null,
      },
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
      },
    }),
    prisma.birthdayGreeting.findMany({
      where: {
        shopId: shop.id,
        birthdayDate: {
          gte: isoDate(addDaysISO(today, -366)),
          lte: isoDate(addDaysISO(today, 400), true),
        },
      },
      include: { coupon: true },
    }),
    offerRows(shop.id, now),
  ])

  const redemptions = await loadRedemptions(greetings.map((greeting) => greeting.couponId))
  const allRows = buildBirthdayRows(profiles, greetings, redemptions, today, now)
  const summary = summariseBirthdays(allRows)

  const search = query.q?.trim().toLowerCase()
  const filtered = allRows.filter((row) => {
    if (row.birthday.daysUntil > query.window) return false
    if (query.consent === 'READY' && !row.customer.consent.birthday) return false
    if (query.consent === 'MISSING' && row.customer.consent.birthday) return false
    if (query.status === 'NONE' && row.greeting) return false
    if (query.status !== 'ALL' && query.status !== 'NONE' && row.greeting?.status !== query.status) {
      return false
    }
    if (search) {
      const haystack = `${row.customer.name} ${row.customer.phone} ${row.customer.email ?? ''}`
      if (!haystack.toLowerCase().includes(search)) return false
    }
    return true
  })

  const total = filtered.length
  const pages = Math.ceil(total / query.limit)

  return {
    birthdays: filtered.slice((query.page - 1) * query.limit, query.page * query.limit),
    offers,
    summary,
    today,
    defaults: {
      windowDays: query.window,
      validBeforeDays: BIRTHDAY_WINDOW_DAYS,
      validAfterDays: BIRTHDAY_WINDOW_DAYS,
      channel: 'WHATSAPP',
      messageTemplate: DEFAULT_BIRTHDAY_MESSAGE,
    },
    meta: { page: query.page, limit: query.limit, total, pages },
  }
}

function knownUniqueViolation(error) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

async function uniqueCouponCode(tx, shopId, profile, occurrence) {
  const monthDay = `${occurrence.slice(5, 7)}${occurrence.slice(8, 10)}`

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = birthdayCouponCode(
      profile.name,
      monthDay,
      crypto.randomBytes(3).toString('hex'),
    )
    const existing = await tx.coupon.findFirst({ where: { shopId, code } })
    if (!existing) return code
  }

  throw ApiError.conflict(
    'COUPON_CODE_CONFLICT',
    'A unique birthday code could not be generated. Please try again.',
  )
}

async function prepareOne(shop, template, profile, options, { actorUserId, ip }) {
  const occurrence = options.occurrence
  const validUntil = addDaysISO(occurrence, options.validAfterDays)

  return prisma.$transaction(async (tx) => {
    const code = await uniqueCouponCode(tx, shop.id, profile, occurrence)
    const coupon = await tx.coupon.create({
      data: {
        shopId: shop.id,
        code,
        label: template.label,
        description: `Birthday greeting for ${profile.name}`,
        type: template.type,
        value: template.value,
        minOrderPaise: template.minOrderPaise,
        maxDiscountPaise: template.maxDiscountPaise,
        usageLimit: 1,
        perCustomerLimit: 1,
        usedCount: 0,
        isActive: true,
        startsAt: isoDate(addDaysISO(occurrence, -options.validBeforeDays)),
        endsAt: isoDate(validUntil, true),
        firstOrderOnly: false,
        newCustomerOnly: false,
        birthdayOnly: true,
        birthdayTemplate: false,
        eligibleProductIds: template.eligibleProductIds ?? [],
        eligibleCategoryIds: template.eligibleCategoryIds ?? [],
      },
    })

    const message = renderBirthdayMessage(options.messageTemplate, {
      name: profile.name,
      shopName: shop.name,
      code: coupon.code,
      offer: couponDescription(template),
      validUntil: friendlyDate(validUntil),
    })

    const greeting = await tx.birthdayGreeting.create({
      data: {
        shopId: shop.id,
        customerId: profile.id,
        couponId: coupon.id,
        templateId: template.id,
        birthdayDate: isoDate(occurrence),
        status: 'PREPARED',
        channel: options.channel,
        message,
        createdByUserId: actorUserId,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: shop.id,
        action: 'birthday.prepared',
        entity: 'birthday_greeting',
        entityId: greeting.id,
        metadata: {
          customerId: profile.id,
          couponId: coupon.id,
          templateId: template.id,
          code: coupon.code,
          birthdayDate: occurrence,
        },
        ip,
      },
    })

    return {
      greetingId: greeting.id,
      customerId: profile.id,
      customerName: profile.name,
      code: coupon.code,
      birthdayDate: occurrence,
      validUntil,
      message,
    }
  })
}

export async function prepareBirthdayCoupons(shop, body, { actorUserId, ip }) {
  const template = await prisma.coupon.findFirst({
    where: { id: body.offerId, shopId: shop.id },
  })
  if (!template) {
    throw ApiError.notFound('COUPON_NOT_FOUND', 'That birthday offer does not exist.')
  }
  if (!template.birthdayOnly || !template.birthdayTemplate) {
    throw ApiError.badRequest(
      'COUPON_NOT_BIRTHDAY_TEMPLATE',
      'Choose a reusable birthday offer, not a regular coupon.',
    )
  }
  if (!template.isActive) {
    throw ApiError.badRequest(
      'COUPON_INACTIVE',
      'This birthday offer is paused. Activate it before preparing greetings.',
    )
  }

  const today = todayISO(shop.timezone)
  const customerIds = [...new Set(body.customerIds ?? [])]
  const profiles = customerIds.length
    ? await prisma.customerProfile.findMany({
        where: { shopId: shop.id, id: { in: customerIds } },
        select: {
          id: true,
          name: true,
          phone: true,
          birthday: true,
          birthdayConsent: true,
          deletionRequestedAt: true,
        },
      })
    : await prisma.customerProfile.findMany({
        where: {
          shopId: shop.id,
          birthday: { not: null },
          deletionRequestedAt: null,
        },
        select: {
          id: true,
          name: true,
          phone: true,
          birthday: true,
          birthdayConsent: true,
          deletionRequestedAt: true,
        },
      })

  if (customerIds.length > 0 && profiles.length !== customerIds.length) {
    throw ApiError.badRequest(
      'COUPON_CUSTOMER_INVALID',
      'One of the selected customers does not belong to this bakery.',
    )
  }

  const existing = await prisma.birthdayGreeting.findMany({
    where: {
      shopId: shop.id,
      customerId: { in: profiles.map((profile) => profile.id) },
    },
    select: { customerId: true, birthdayDate: true },
  })
  const seen = new Set(
    existing.map((greeting) => `${greeting.customerId}|${dateToISO(greeting.birthdayDate)}`),
  )

  const messageTemplate = body.messageTemplate?.trim() || DEFAULT_BIRTHDAY_MESSAGE
  const issued = []
  const skipped = []

  for (const profile of profiles) {
    if (!profile.birthday) {
      skipped.push({ customerId: profile.id, name: profile.name, reason: 'NO_BIRTHDAY' })
      continue
    }
    if (!canSendBirthdayGreeting(profile)) {
      skipped.push({
        customerId: profile.id,
        name: profile.name,
        reason: 'NO_BIRTHDAY_CONSENT',
      })
      continue
    }

    const occurrence = nextBirthdayISO(profile.birthday, today)
    const daysUntil = daysBetweenISO(today, occurrence)
    if (daysUntil > body.windowDays) {
      skipped.push({
        customerId: profile.id,
        name: profile.name,
        reason: 'OUT_OF_WINDOW',
        birthdayDate: occurrence,
      })
      continue
    }
    if (seen.has(`${profile.id}|${occurrence}`)) {
      skipped.push({
        customerId: profile.id,
        name: profile.name,
        reason: 'ALREADY_PREPARED',
        birthdayDate: occurrence,
      })
      continue
    }

    try {
      const result = await prepareOne(
        shop,
        template,
        profile,
        {
          occurrence,
          validBeforeDays: body.validBeforeDays,
          validAfterDays: body.validAfterDays,
          channel: body.channel,
          messageTemplate,
        },
        { actorUserId, ip },
      )
      issued.push(result)
      seen.add(`${profile.id}|${occurrence}`)
    } catch (error) {
      if (knownUniqueViolation(error)) {
        skipped.push({
          customerId: profile.id,
          name: profile.name,
          reason: 'ALREADY_PREPARED',
          birthdayDate: occurrence,
        })
        continue
      }
      throw error
    }
  }

  return {
    offer: serializeAdminCoupon(template),
    issued,
    skipped,
    summary: {
      attempted: profiles.length,
      issued: issued.length,
      skipped: skipped.length,
      windowDays: body.windowDays,
      validBeforeDays: body.validBeforeDays,
      validAfterDays: body.validAfterDays,
      channel: body.channel,
      messageTemplate,
    },
  }
}

export async function updateBirthdayGreeting(shop, greetingId, body, { actorUserId, ip }) {
  const greeting = await prisma.birthdayGreeting.findFirst({
    where: { id: greetingId, shopId: shop.id },
    include: { coupon: true, customer: true },
  })
  if (!greeting) {
    throw ApiError.notFound('BIRTHDAY_GREETING_NOT_FOUND', 'That birthday greeting does not exist.')
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.birthdayGreeting.update({
      where: { id: greeting.id },
      data: {
        status: body.status,
        ...(body.channel ? { channel: body.channel } : {}),
        sentAt: body.status === 'SENT' ? new Date() : null,
      },
      include: { coupon: true, customer: true },
    })

    await tx.auditLog.create({
      data: {
        actorUserId,
        shopId: shop.id,
        action: body.status === 'SENT' ? 'birthday.marked_sent' : 'birthday.reopened',
        entity: 'birthday_greeting',
        entityId: greeting.id,
        metadata: { channel: saved.channel, couponCode: saved.coupon?.code ?? null },
        ip,
      },
    })

    return saved
  })

  const redemptions = await loadRedemptions([updated.couponId])
  return {
    ...greetingPayload(updated, {
      coupon: updated.coupon,
      redemption: redemptions.get(updated.couponId),
    }),
    customer: {
      id: updated.customer.id,
      name: updated.customer.name,
      phone: updated.customer.phone,
      email: updated.customer.email,
    },
  }
}

export async function listBirthdayActivity(shop, { status = 'ALL', page, limit }) {
  const [greetings, orders] = await Promise.all([
    prisma.birthdayGreeting.findMany({
      where: { shopId: shop.id },
      include: {
        coupon: true,
        customer: { select: { id: true, name: true, phone: true, email: true } },
      },
      orderBy: [{ birthdayDate: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.order.findMany({
      where: { shopId: shop.id, couponId: { not: null }, status: REDEEMABLE },
      select: {
        id: true,
        code: true,
        couponId: true,
        totalPaise: true,
        discountPaise: true,
        placedAt: true,
      },
      orderBy: { placedAt: 'desc' },
    }),
  ])

  const byCoupon = new Map()
  for (const order of orders) {
    if (!byCoupon.has(order.couponId)) byCoupon.set(order.couponId, order)
  }

  const rows = greetings.map((greeting) => ({
    ...greetingPayload(greeting, {
      coupon: greeting.coupon,
      redemption: byCoupon.get(greeting.couponId),
    }),
    templateId: greeting.templateId,
    customer: {
      id: greeting.customer.id,
      name: greeting.customer.name,
      phone: greeting.customer.phone,
      email: greeting.customer.email,
    },
  }))

  const redeemedRows = rows.filter((row) => row.status === 'REDEEMED')
  const discountGivenPaise = redeemedRows.reduce(
    (sum, row) => sum + (row.redemption?.discountPaise ?? 0),
    0,
  )
  const revenuePaise = redeemedRows.reduce(
    (sum, row) => sum + (row.redemption?.totalPaise ?? 0),
    0,
  )

  const summary = {
    total: rows.length,
    prepared: rows.filter((row) => row.status === 'PREPARED').length,
    sent: rows.filter((row) => row.status === 'SENT').length,
    redeemed: redeemedRows.length,
    expired: rows.filter((row) => row.status === 'EXPIRED').length,
    discountGivenPaise,
    revenuePaise,
    averageOrderValuePaise: redeemedRows.length
      ? Math.round(revenuePaise / redeemedRows.length)
      : 0,
    conversionRate: rows.length ? Math.round((redeemedRows.length / rows.length) * 100) : 0,
  }

  const filtered = status === 'ALL' ? rows : rows.filter((row) => row.status === status)
  const total = filtered.length

  return {
    greetings: filtered.slice((page - 1) * limit, page * limit),
    summary,
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  }
}
