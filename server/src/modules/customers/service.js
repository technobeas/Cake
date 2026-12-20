import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { dateToISO } from '../../lib/dates.js'
import { loyaltyConfig, publicLoyaltyConfig, loyaltyAccountSummary } from './loyalty.js'

export const CONSENT_TYPES = ['TERMS', 'PRIVACY', 'MARKETING', 'BIRTHDAY', 'PUSH', 'TRANSACTIONAL']
export const REQUIRED_CONSENTS = ['TERMS', 'PRIVACY', 'TRANSACTIONAL']
export const POLICY_VERSION = '2026-11-01'

export function serializeCustomer(customer) {
  if (!customer) return null
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    birthday: customer.birthday ? dateToISO(customer.birthday) : null,
    referralCode: customer.referralCode,
    deletionRequestedAt: customer.deletionRequestedAt,
    createdAt: customer.createdAt,
  }
}

export function serializeAddress(address) {
  return {
    id: address.id,
    label: address.label,
    recipient: address.recipient,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2,
    area: address.area,
    landmark: address.landmark,
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    instructions: address.instructions,
    isDefault: address.isDefault,
  }
}

/**
 * Consent records are append-only. The latest row per type is the current
 * state, so we keep a full history of what was granted, when and from where.
 */
export async function listConsentState(tx, shopId, customerId) {
  const rows = await tx.customerConsent.findMany({
    where: { shopId, customerId },
    orderBy: { createdAt: 'asc' },
  })

  const latest = new Map()
  for (const row of rows) latest.set(row.type, row)

  return CONSENT_TYPES.map((type) => {
    const row = latest.get(type)
    return {
      type,
      granted: row ? row.granted : false,
      required: REQUIRED_CONSENTS.includes(type),
      policyVersion: row?.policyVersion ?? POLICY_VERSION,
      source: row?.source ?? null,
      updatedAt: row?.createdAt ?? null,
    }
  })
}

const CONSENT_FLAGS = {
  MARKETING: 'marketingConsent',
  BIRTHDAY: 'birthdayConsent',
  PUSH: 'pushConsent',
}

export async function recordConsent(tx, { shopId, customerId, type, granted, source = 'account' }) {
  if (REQUIRED_CONSENTS.includes(type) && !granted) {
    throw ApiError.badRequest(
      'CONSENT_REQUIRED',
      'Terms, privacy and order-update consent are required to keep your account open.',
    )
  }

  const consent = await tx.customerConsent.create({
    data: {
      shopId,
      customerId,
      type,
      granted,
      source,
      policyVersion: POLICY_VERSION,
      ...(granted ? {} : { revokedAt: new Date() }),
    },
  })

  // Snapshot the optional flags for fast admin filtering; the history above is
  // still the source of truth.
  const flag = CONSENT_FLAGS[type]
  if (flag) {
    await tx.customerProfile.update({
      where: { id: customerId },
      data: { [flag]: granted },
    })
  }

  return consent
}

export async function recordRegistrationConsents(tx, { shopId, customerId, consents }) {
  const entries = [
    ['TERMS', true],
    ['PRIVACY', true],
    ['TRANSACTIONAL', true],
    ['MARKETING', Boolean(consents?.marketing)],
    ['BIRTHDAY', Boolean(consents?.birthday)],
    ['PUSH', Boolean(consents?.push)],
  ]

  for (const [type, granted] of entries) {
    await recordConsent(tx, { shopId, customerId, type, granted, source: 'registration' })
  }
}

const DASHBOARD_REFERRAL_LIMIT = 8

export async function customerDashboard(shop, customer, client = prisma) {
  const config = loyaltyConfig(shop)
  const referralWhere = { shopId: shop.id, referrerId: customer.id }
  const [
    summary,
    consents,
    addresses,
    referral,
    referrals,
    referralTotal,
    referralRewarded,
    referralReceived,
    recentOrders,
    completedOrders,
  ] = await Promise.all([
    loyaltyAccountSummary(client, shop.id, customer.id),
    listConsentState(client, shop.id, customer.id),
    client.customerAddress.findMany({
      where: { shopId: shop.id, customerId: customer.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    }),
    customer.referralCode
      ? client.customerProfile.findFirst({
          where: { shopId: shop.id, referralCode: customer.referralCode },
          select: { referralCode: true },
        })
      : null,
    client.referral.findMany({
      where: referralWhere,
      orderBy: { createdAt: 'desc' },
      take: DASHBOARD_REFERRAL_LIMIT,
      include: { referee: { select: { name: true, createdAt: true } } },
    }),
    client.referral.count({ where: referralWhere }),
    client.referral.aggregate({
      where: { ...referralWhere, status: 'REWARDED' },
      _sum: { rewardPoints: true },
    }),
    client.referral.findFirst({
      where: { shopId: shop.id, refereeId: customer.id },
      select: {
        status: true,
        rewardPoints: true,
        createdAt: true,
        qualifiedAt: true,
        rewardedAt: true,
      },
    }),
    client.order.count({ where: { shopId: shop.id, customerId: customer.id } }),
    client.order.count({
      where: { shopId: shop.id, customerId: customer.id, status: 'COMPLETED' },
    }),
  ])

  return {
    customer: serializeCustomer(customer),
    loyalty: {
      ...summary,
      config: publicLoyaltyConfig(config),
    },
    consents,
    addresses: addresses.map(serializeAddress),
    referral: {
      code: referral?.referralCode ?? customer.referralCode ?? null,
      referredBy: referralReceived
        ? {
            status: referralReceived.status,
            rewardPoints: referralReceived.rewardPoints,
            createdAt: referralReceived.createdAt,
            qualifiedAt: referralReceived.qualifiedAt,
            rewardedAt: referralReceived.rewardedAt,
          }
        : null,
      invited: referrals.map((entry) => ({
        id: entry.id,
        name: `${entry.referee.name.split(' ')[0]} ${entry.referee.name.split(' ').slice(-1)[0]?.slice(0, 1) ?? ''}.`.trim(),
        status: entry.status,
        rewardPoints: entry.rewardPoints,
        createdAt: entry.createdAt,
        rewardedAt: entry.rewardedAt,
      })),
      meta: {
        page: 1,
        limit: DASHBOARD_REFERRAL_LIMIT,
        total: referralTotal,
        pages: Math.max(1, Math.ceil(referralTotal / DASHBOARD_REFERRAL_LIMIT)),
      },
      rewardedPoints: referralRewarded._sum.rewardPoints ?? 0,
    },
    stats: { orders: recentOrders, completedOrders },
  }
}

export async function setDefaultAddress(tx, shopId, customerId, addressId) {
  await tx.customerAddress.updateMany({
    where: { shopId, customerId },
    data: { isDefault: false },
  })
  return tx.customerAddress.update({ where: { id: addressId }, data: { isDefault: true } })
}
