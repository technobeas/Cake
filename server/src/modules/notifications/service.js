import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { dateToISO, daysBetweenISO, nextBirthdayISO, todayISO } from '../../lib/dates.js'
import { hasPermission } from '../../lib/permissions.js'
import { emitNotification } from '../../lib/realtime.js'
import { recordConsent } from '../customers/service.js'
import { isSafePushEndpoint, pushConfigured, pushPublicKey, sendWebPush } from './push.js'
import {
  DEFAULT_PREFERENCES,
  MARKETING_TYPES,
  PREFERENCE_KEYS,
  adminNotificationCopy,
  marketingNotificationCopy,
  notificationMeta,
  pushPreferenceForType,
} from './templates.js'

const flushLocks = new Map()

export function serializeNotification(row) {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    audience: row.audience,
    title: row.title,
    body: row.body,
    link: row.link,
    isRead: Boolean(row.readAt),
    readAt: row.readAt,
    createdAt: row.createdAt,
  }
}

export function serializePreferences(preference) {
  const merged = { ...DEFAULT_PREFERENCES, ...preference }
  return {
    orderUpdates: merged.orderUpdates,
    paymentUpdates: merged.paymentUpdates,
    offers: merged.offers,
    birthdayOffers: merged.birthdayOffers,
    bakeryUpdates: merged.bakeryUpdates,
    pushEnabled: merged.pushEnabled,
    pushTransactional: merged.pushTransactional,
    pushMarketing: merged.pushMarketing,
    pushConfigured: pushConfigured(),
  }
}

export async function ensurePreferences(client, shopId, customerId) {
  return client.notificationPreference.upsert({
    where: { customerId },
    create: { shopId, customerId },
    update: {},
  })
}

export async function getCustomerPreferences(shopId, customerId) {
  const preference = await ensurePreferences(prisma, shopId, customerId)
  return serializePreferences(preference)
}

export async function updateCustomerPreferences(shopId, customerId, updates) {
  const data = {}
  for (const key of PREFERENCE_KEYS) {
    if (updates[key] !== undefined) data[key] = Boolean(updates[key])
  }
  if (Object.keys(data).length === 0) {
    return getCustomerPreferences(shopId, customerId)
  }

  // Turning the browser-popup switch on is the consent moment. The history row
  // keeps the audit trail even if the person later pauses push without
  // revoking their marketing choices.
  if (data.pushEnabled === true) {
    const customer = await prisma.customerProfile.findFirst({
      where: { id: customerId, shopId },
      select: { pushConsent: true },
    })
    if (customer && !customer.pushConsent) {
      await recordConsent(prisma, {
        shopId,
        customerId,
        type: 'PUSH',
        granted: true,
        source: 'account',
      })
    }
  }

  const preference = await prisma.notificationPreference.upsert({
    where: { customerId },
    create: { shopId, customerId, ...data },
    update: data,
  })
  return serializePreferences(preference)
}

function marketingConsentGranted(customer, meta) {
  if (!customer) return false
  if (customer.deletionRequestedAt) return false
  return meta.consent === 'BIRTHDAY'
    ? Boolean(customer.birthdayConsent)
    : Boolean(customer.marketingConsent)
}

function preferenceAllows(preference, meta) {
  const merged = { ...DEFAULT_PREFERENCES, ...preference }
  if (!meta.preference) return true
  return merged[meta.preference] !== false
}

/**
 * Create one customer inbox row. Returns null when the customer has turned that
 * category off or no longer has the marketing consent the type requires.
 */
export async function notifyCustomer(
  client,
  shop,
  { customerId, type, title, body, link, dedupeKey = null },
) {
  if (!customerId) return null
  const meta = notificationMeta(type)
  const [customer, preference] = await Promise.all([
    client.customerProfile.findUnique({ where: { id: customerId } }),
    client.notificationPreference.findUnique({ where: { customerId } }),
  ])
  if (!customer || customer.deletionRequestedAt) return null
  if (!preferenceAllows(preference, meta)) return null
  if (meta.category === 'MARKETING' && !marketingConsentGranted(customer, meta)) return null

  try {
    return await client.notification.create({
      data: {
        shopId: shop.id,
        audience: 'CUSTOMER',
        category: meta.category,
        type,
        recipientCustomerId: customerId,
        title,
        body,
        link: link || null,
        dedupeKey,
      },
    })
  } catch (error) {
    if (error?.code !== 'P2002' || !dedupeKey) throw error
    return client.notification.findFirst({ where: { shopId: shop.id, dedupeKey } })
  }
}

export async function listAdminRecipients(client, shopId) {
  const members = await client.shopUser.findMany({
    where: { shopId, isActive: true, user: { isActive: true } },
    include: { user: { select: { id: true, name: true } } },
  })
  return members.filter((member) => hasPermission(member, 'notifications.view'))
}

async function createAdminNotifications(client, shopId, recipients, payload) {
  if (recipients.length === 0) return 0
  const { type, title, body, link, dedupeKey } = payload
  const rows = recipients.map((member) => ({
    shopId,
    audience: 'ADMIN',
    category: 'ADMIN',
    type,
    recipientUserId: member.user.id,
    title,
    body,
    link: link || null,
    dedupeKey: dedupeKey ? `${dedupeKey}:${member.user.id}` : null,
  }))
  const result = await client.notification.createMany({ data: rows, skipDuplicates: true })
  if (result.count > 0) {
    emitNotification(shopId, {
      type,
      title,
      count: result.count,
    })
  }
  return result.count
}

export async function notifyAdmins(client, shop, { type, title, body, link, dedupeKey = null }) {
  const recipients = await listAdminRecipients(client, shop.id)
  return createAdminNotifications(client, shop.id, recipients, {
    type,
    title,
    body,
    link,
    dedupeKey,
  })
}

export async function notifyAdminsForOrder(client, shop, type, order, { dedupeKey } = {}) {
  const copy = adminNotificationCopy(type, {
    code: order.code,
    customerName: order.customerName,
    totalLabel: formatRupees(order.totalPaise),
    pickupLabel: order.pickupDate
      ? `Pickup ${dateToISO(order.pickupDate)}${order.pickupWindow?.label ? ` · ${order.pickupWindow.label}` : ''}`
      : null,
  })
  if (!copy) return 0
  return notifyAdmins(client, shop, { type, ...copy, dedupeKey })
}

function scopeWhere({ shopId, audience, customerId, userId }) {
  if (audience === 'CUSTOMER' && !customerId) {
    throw new Error('A customer scope is required')
  }
  if (audience === 'ADMIN' && !userId) throw new Error('A user scope is required')
  return {
    shopId,
    audience,
    ...(audience === 'CUSTOMER'
      ? { recipientCustomerId: customerId }
      : { recipientUserId: userId }),
  }
}

export async function listNotifications(
  {
    shopId,
    audience,
    customerId,
    userId,
    page = 1,
    limit = 20,
    unreadOnly = false,
    days = null,
  },
  client = prisma,
) {
  const scope = scopeWhere({ shopId, audience, customerId, userId })
  // Customer inboxes only keep a recent window; admins still see their full history.
  const window = days
    ? { createdAt: { gte: new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000) } }
    : {}
  const where = {
    ...scope,
    ...window,
    clearedAt: null,
    ...(unreadOnly ? { readAt: null } : {}),
  }
  const [rows, total, unread] = await Promise.all([
    client.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    client.notification.count({ where }),
    client.notification.count({
      where: { ...scope, ...window, clearedAt: null, readAt: null },
    }),
  ])

  return {
    notifications: rows.map(serializeNotification),
    meta: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
      unread,
      days: days ?? null,
    },
  }
}

export async function notificationSummary(
  { shopId, audience, customerId, userId, days = null },
  client = prisma,
) {
  const scope = scopeWhere({ shopId, audience, customerId, userId })
  const window = days
    ? { createdAt: { gte: new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000) } }
    : {}
  const [unread, total] = await Promise.all([
    client.notification.count({
      where: { ...scope, ...window, clearedAt: null, readAt: null },
    }),
    client.notification.count({ where: { ...scope, ...window, clearedAt: null } }),
  ])
  return { unread, total }
}

export async function markNotificationRead(
  { shopId, audience, customerId, userId, id },
  client = prisma,
) {
  const result = await client.notification.updateMany({
    where: { ...scopeWhere({ shopId, audience, customerId, userId }), id, clearedAt: null },
    data: { readAt: new Date() },
  })
  if (result.count === 0) {
    throw ApiError.notFound('NOTIFICATION_NOT_FOUND', 'That notification does not exist.')
  }
}

export async function markAllNotificationsRead(
  { shopId, audience, customerId, userId },
  client = prisma,
) {
  const result = await client.notification.updateMany({
    where: {
      ...scopeWhere({ shopId, audience, customerId, userId }),
      clearedAt: null,
      readAt: null,
    },
    data: { readAt: new Date() },
  })
  return result.count
}

export async function clearNotification(
  { shopId, audience, customerId, userId, id },
  client = prisma,
) {
  const result = await client.notification.updateMany({
    where: { ...scopeWhere({ shopId, audience, customerId, userId }), id, clearedAt: null },
    data: { clearedAt: new Date() },
  })
  if (result.count === 0) {
    throw ApiError.notFound('NOTIFICATION_NOT_FOUND', 'That notification does not exist.')
  }
}

export async function clearAllNotifications(
  { shopId, audience, customerId, userId },
  client = prisma,
) {
  const result = await client.notification.updateMany({
    where: { ...scopeWhere({ shopId, audience, customerId, userId }), clearedAt: null },
    data: { clearedAt: new Date() },
  })
  return result.count
}

export async function syncOperationalNotifications(shop) {
  const today = todayISO(shop.timezone)
  const [ingredients, customers, recipients] = await Promise.all([
    prisma.ingredient.findMany({
      where: { shopId: shop.id, isActive: true },
      select: { id: true, name: true, unit: true, onHand: true, reorderLevel: true },
    }),
    prisma.customerProfile.findMany({
      where: { shopId: shop.id, birthday: { not: null }, deletionRequestedAt: null },
      select: { id: true, name: true, birthday: true },
    }),
    listAdminRecipients(prisma, shop.id),
  ])

  let created = 0
  for (const ingredient of ingredients) {
    const low = Number(ingredient.onHand) <= 0
    const near =
      Number(ingredient.reorderLevel) > 0 &&
      Number(ingredient.onHand) <= Number(ingredient.reorderLevel)
    if (!low && !near) continue
    const copy = adminNotificationCopy('LOW_STOCK', {
      ingredientName: ingredient.name,
      onHandLabel: stockLabel(ingredient.onHand, ingredient.unit),
      reorderLabel:
        Number(ingredient.reorderLevel) > 0
          ? stockLabel(ingredient.reorderLevel, ingredient.unit)
          : null,
    })
    created += await createAdminNotifications(prisma, shop.id, recipients, {
      type: 'LOW_STOCK',
      ...copy,
      dedupeKey: `low-stock:${ingredient.id}:${today}`,
    })
  }

  for (const customer of customers) {
    const occurrence = nextBirthdayISO(customer.birthday, today)
    if (!occurrence) continue
    const distance = daysBetweenISO(today, occurrence)
    if (distance == null || distance < 0 || distance > 7) continue
    const copy = adminNotificationCopy('BIRTHDAY_REMINDER', {
      customerName: customer.name,
      dateLabel: new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
      }).format(new Date(`${occurrence}T00:00:00.000Z`)),
    })
    created += await createAdminNotifications(prisma, shop.id, recipients, {
      type: 'BIRTHDAY_REMINDER',
      ...copy,
      dedupeKey: `birthday-reminder:${customer.id}:${occurrence}`,
    })
  }

  return created
}

export async function notifyLowStock(shop, ingredient) {
  if (!ingredient) return 0
  const low = Number(ingredient.onHand) <= 0
  const near =
    Number(ingredient.reorderLevel) > 0 &&
    Number(ingredient.onHand) <= Number(ingredient.reorderLevel)
  if (!low && !near) return 0
  const copy = adminNotificationCopy('LOW_STOCK', {
    ingredientName: ingredient.name,
    onHandLabel: stockLabel(ingredient.onHand, ingredient.unit),
    reorderLabel:
      Number(ingredient.reorderLevel) > 0
        ? stockLabel(ingredient.reorderLevel, ingredient.unit)
        : null,
  })
  return notifyAdmins(prisma, shop, {
    type: 'LOW_STOCK',
    ...copy,
    dedupeKey: `low-stock:${ingredient.id}:${todayISO(shop.timezone)}`,
  })
}

export async function broadcastMarketing(shop, input, { actorUserId, ip } = {}) {
  const type = input.type
  if (!MARKETING_TYPES.includes(type) || type === 'BIRTHDAY_OFFER') {
    throw ApiError.badRequest(
      'INVALID_BROADCAST_TYPE',
      'Choose a new product, offer, coupon or festival announcement.',
    )
  }
  const meta = notificationMeta(type)
  const customers = await prisma.customerProfile.findMany({
    where: {
      shopId: shop.id,
      deletionRequestedAt: null,
      ...(meta.consent === 'BIRTHDAY'
        ? { birthdayConsent: true }
        : { marketingConsent: true }),
    },
    select: { id: true, name: true },
  })
  if (customers.length === 0) {
    return { type, audience: 0, created: 0 }
  }

  const preferences = await prisma.notificationPreference.findMany({
    where: { shopId: shop.id, customerId: { in: customers.map((entry) => entry.id) } },
  })
  const byCustomer = new Map(preferences.map((entry) => [entry.customerId, entry]))
  const eligible = customers.filter((customer) => {
    const preference = byCustomer.get(customer.id)
    if (!preference) return true
    return preference[meta.preference] !== false
  })

  if (eligible.length === 0) {
    return { type, audience: 0, created: 0 }
  }

  const copy = marketingNotificationCopy(type, input)
  const result = await prisma.notification.createMany({
    data: eligible.map((customer) => ({
      shopId: shop.id,
      audience: 'CUSTOMER',
      category: 'MARKETING',
      type,
      recipientCustomerId: customer.id,
      title: copy.title,
      body: copy.body,
      link: copy.link,
    })),
  })

  await prisma.auditLog.create({
    data: {
      actorUserId,
      shopId: shop.id,
      action: 'notifications.broadcast',
      entity: 'notification',
      metadata: {
        type,
        audience: eligible.length,
        created: result.count,
        title: copy.title,
        couponCode: input.couponCode ?? null,
      },
      ip,
    },
  })

  const push = await flushPendingPush(shop.id)
  return {
    type,
    audience: eligible.length,
    created: result.count,
    push: { ...push, configured: pushConfigured() },
  }
}

export async function registerPushSubscription(shop, customer, input, userAgent = null) {
  if (!pushConfigured()) {
    throw ApiError.badRequest(
      'PUSH_NOT_CONFIGURED',
      'Browser push is not configured on this studio yet. In-app notifications still work.',
    )
  }
  if (!customer.pushConsent) {
    throw ApiError.badRequest(
      'PUSH_CONSENT_REQUIRED',
      'Turn on browser notification consent before subscribing this device.',
    )
  }
  const endpoint = String(input?.endpoint ?? '').trim()
  const p256dh = String(input?.keys?.p256dh ?? '').trim()
  const auth = String(input?.keys?.auth ?? '').trim()
  if (!isSafePushEndpoint(endpoint) || !p256dh || !auth) {
    throw ApiError.badRequest('INVALID_PUSH_SUBSCRIPTION', 'That browser subscription is not valid.')
  }

  const subscription = await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: {
      shopId: shop.id,
      customerId: customer.id,
      endpoint,
      p256dh,
      auth,
      userAgent: userAgent?.slice(0, 300) || null,
    },
    update: {
      shopId: shop.id,
      customerId: customer.id,
      userId: null,
      p256dh,
      auth,
      userAgent: userAgent?.slice(0, 300) || null,
      failures: 0,
    },
  })

  await prisma.notificationPreference.upsert({
    where: { customerId: customer.id },
    create: { shopId: shop.id, customerId: customer.id, pushEnabled: true },
    update: { pushEnabled: true },
  })

  return subscription
}

async function storePushSubscription(
  shopId,
  { customerId = null, userId = null, input, userAgent = null },
) {
  const endpoint = String(input?.endpoint ?? '').trim()
  const p256dh = String(input?.keys?.p256dh ?? '').trim()
  const auth = String(input?.keys?.auth ?? '').trim()
  if (!isSafePushEndpoint(endpoint) || !p256dh || !auth) {
    throw ApiError.badRequest('INVALID_PUSH_SUBSCRIPTION', 'That browser subscription is not valid.')
  }

  return prisma.pushSubscription.upsert({
    where: { endpoint },
    create: {
      shopId,
      customerId,
      userId,
      endpoint,
      p256dh,
      auth,
      userAgent: userAgent?.slice(0, 300) || null,
    },
    update: {
      shopId,
      customerId,
      userId,
      p256dh,
      auth,
      userAgent: userAgent?.slice(0, 300) || null,
      failures: 0,
    },
  })
}

export async function registerAdminPushSubscription(shop, user, input, userAgent = null) {
  if (!pushConfigured()) {
    throw ApiError.badRequest(
      'PUSH_NOT_CONFIGURED',
      'Browser push is not configured on this studio yet. In-app notifications still work.',
    )
  }
  return storePushSubscription(shop.id, {
    userId: user.id,
    input,
    userAgent,
  })
}

export async function removeAdminPushSubscription(shop, user, endpoint) {
  await prisma.pushSubscription.deleteMany({
    where: { shopId: shop.id, userId: user.id, endpoint },
  })
  const remaining = await prisma.pushSubscription.count({
    where: { shopId: shop.id, userId: user.id },
  })
  return { remaining, pushConfigured: pushConfigured(), publicKey: pushPublicKey() }
}

export async function removePushSubscription(shop, customer, endpoint) {
  await prisma.pushSubscription.deleteMany({
    where: { shopId: shop.id, customerId: customer.id, endpoint },
  })
  const remaining = await prisma.pushSubscription.count({
    where: { shopId: shop.id, customerId: customer.id },
  })
  if (remaining === 0) {
    await prisma.notificationPreference.updateMany({
      where: { shopId: shop.id, customerId: customer.id },
      data: { pushEnabled: false },
    })
  }
  return { remaining, pushConfigured: pushConfigured(), publicKey: pushPublicKey() }
}

export function pushConfiguration() {
  return { configured: pushConfigured(), publicKey: pushPublicKey() }
}

async function customerPushAllowed(notification) {
  const customer = notification.customer
  if (!customer || customer.deletionRequestedAt || !customer.pushConsent) return false
  const preference = { ...DEFAULT_PREFERENCES, ...customer.notificationPreference }
  if (!preference.pushEnabled) return false
  const meta = notificationMeta(notification.type)
  if (meta.category === 'MARKETING' && !marketingConsentGranted(customer, meta)) return false
  if (meta.category === 'ADMIN') return false
  const key = pushPreferenceForType(notification.type)
  return key ? preference[key] !== false : false
}

async function runCustomerPushFlush(shopId) {
  if (!pushConfigured()) return { sent: 0, skipped: 0 }
  const pending = await prisma.notification.findMany({
    where: {
      shopId,
      audience: 'CUSTOMER',
      pushedAt: null,
      clearedAt: null,
      createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: 'asc' },
    take: 100,
    include: {
      customer: {
        include: {
          notificationPreference: true,
          pushSubscriptions: true,
        },
      },
    },
  })

  let sent = 0
  let skipped = 0
  for (const notification of pending) {
    if (!(await customerPushAllowed(notification))) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { pushedAt: new Date() },
      })
      skipped += 1
      continue
    }

    const subscriptions = notification.customer.pushSubscriptions ?? []
    if (subscriptions.length === 0) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { pushedAt: new Date() },
      })
      skipped += 1
      continue
    }

    const payload = {
      title: notification.title,
      body: notification.body,
      url: notification.link || '/account/notifications',
      notificationId: notification.id,
      type: notification.type,
    }

    let delivered = false
    let transientFailure = false
    for (const subscription of subscriptions) {
      const outcome = await sendWebPush(subscription, payload)
      if (outcome.ok) {
        delivered = true
        await prisma.pushSubscription.update({
          where: { id: subscription.id },
          data: { lastUsedAt: new Date(), failures: 0 },
        })
      } else if (outcome.gone) {
        await prisma.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => {})
      } else if (outcome.transient) {
        transientFailure = true
        await prisma.pushSubscription.update({
          where: { id: subscription.id },
          data: { failures: { increment: 1 } },
        })
      }
    }

    if (delivered || !transientFailure) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { pushedAt: new Date() },
      })
      if (delivered) sent += 1
      else skipped += 1
    }
  }

  return { sent, skipped }
}

async function runAdminPushFlush(shopId) {
  if (!pushConfigured()) return { sent: 0, skipped: 0 }
  const pending = await prisma.notification.findMany({
    where: {
      shopId,
      audience: 'ADMIN',
      pushedAt: null,
      clearedAt: null,
      recipientUserId: { not: null },
      createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: 'asc' },
    take: 100,
    include: {
      user: {
        include: {
          pushSubscriptions: { where: { shopId } },
        },
      },
    },
  })

  let sent = 0
  let skipped = 0
  for (const notification of pending) {
    const subscriptions = (notification.user?.pushSubscriptions ?? []).filter(
      (subscription) => subscription.userId === notification.recipientUserId,
    )
    if (subscriptions.length === 0) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { pushedAt: new Date() },
      })
      skipped += 1
      continue
    }

    const payload = {
      title: notification.title,
      body: notification.body,
      url: notification.link || '/admin/notifications',
      notificationId: notification.id,
      type: notification.type,
    }

    let delivered = false
    let transientFailure = false
    for (const subscription of subscriptions) {
      const outcome = await sendWebPush(subscription, payload)
      if (outcome.ok) {
        delivered = true
        await prisma.pushSubscription.update({
          where: { id: subscription.id },
          data: { lastUsedAt: new Date(), failures: 0 },
        })
      } else if (outcome.gone) {
        await prisma.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => {})
      } else if (outcome.transient) {
        transientFailure = true
        await prisma.pushSubscription.update({
          where: { id: subscription.id },
          data: { failures: { increment: 1 } },
        })
      }
    }

    if (delivered || !transientFailure) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { pushedAt: new Date() },
      })
      if (delivered) sent += 1
      else skipped += 1
    }
  }

  return { sent, skipped }
}

async function runPushFlush(shopId) {
  const [customer, admin] = await Promise.all([
    runCustomerPushFlush(shopId),
    runAdminPushFlush(shopId),
  ])
  return { sent: customer.sent + admin.sent, skipped: customer.skipped + admin.skipped }
}

/**
 * Push is sent after the business transaction commits, never inside it. A
 * per-shop promise stops two flushes sending the same notification twice.
 */
export function flushPendingPush(shopId) {
  if (!shopId) return Promise.resolve({ sent: 0, skipped: 0 })
  const existing = flushLocks.get(shopId)
  if (existing) return existing
  const run = runPushFlush(shopId).finally(() => flushLocks.delete(shopId))
  flushLocks.set(shopId, run)
  return run
}

export function startPushFlusher(intervalMs = 60_000) {
  if (!pushConfigured()) return () => {}
  const timer = setInterval(() => {
    prisma.shop
      .findMany({ select: { id: true }, where: { status: { in: ['ACTIVE', 'TRIAL'] } } })
      .then((shops) => Promise.all(shops.map((shop) => flushPendingPush(shop.id))))
      .catch(() => {})
  }, intervalMs)
  timer.unref?.()
  return () => clearInterval(timer)
}

/**
 * Birthday reminders and low-stock sweeps also run in the background so the
 * studio inbox stays current even when nobody has the page open.
 */
export function startNotificationSweeper(intervalMs = 6 * 60 * 60 * 1000) {
  const sweep = () => {
    prisma.shop
      .findMany({ where: { status: { in: ['ACTIVE', 'TRIAL'] } } })
      .then(async (shops) => {
        for (const shop of shops) {
          await syncOperationalNotifications(shop)
        }
      })
      .catch(() => {})
  }
  const firstRun = setTimeout(sweep, 10_000)
  firstRun.unref?.()
  const timer = setInterval(sweep, intervalMs)
  timer.unref?.()
  return () => {
    clearTimeout(firstRun)
    clearInterval(timer)
  }
}

function formatRupees(paise) {
  return `₹${Math.round(Number(paise || 0) / 100).toLocaleString('en-IN')}`
}

function stockLabel(quantity, unit) {
  const value = Number(quantity) || 0
  if (unit === 'G') {
    const kg = value / 1000
    return `${Number.isInteger(kg) ? kg : kg.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')} kg`
  }
  if (unit === 'ML') {
    const litres = value / 1000
    return `${Number.isInteger(litres) ? litres : litres.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')} L`
  }
  return `${value} pcs`
}

export { formatRupees }
