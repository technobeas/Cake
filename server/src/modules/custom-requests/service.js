import { Prisma } from '@prisma/client'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, isoToDate, todayISO } from '../../lib/dates.js'
import { assertShopOpen, holidayDateSet } from '../../lib/shopSchedule.js'
import { assertLimit, getShopEntitlements, getShopUsage } from '../../lib/entitlements.js'
import { normalizeCustomCakeConfig } from '../../lib/customCakeConfig.js'
import { makeOrderCode, makePaymentReference, makeRequestCode } from '../../lib/identifiers.js'
import { serializeCustomRequest, serializeOrder } from '../../lib/serializers.js'
import { buildUpiUri } from '../../lib/upi.js'
import { removeUploadedImages, saveCustomRequestImages } from '../../lib/uploads.js'
import { assertPickupCapacity, createPickupReservation } from '../pickup/service.js'

export const customRequestInclude = {
  customer: true,
  order: true,
  images: { orderBy: { position: 'asc' } },
  quotations: {
    orderBy: { version: 'desc' },
    include: { items: { orderBy: { position: 'asc' } } },
  },
  events: { orderBy: { createdAt: 'asc' } },
}

const orderInclude = {
  items: true,
  payments: { orderBy: { createdAt: 'asc' } },
  statusHistory: { orderBy: { createdAt: 'asc' } },
  pickupWindow: true,
}

const STATUS_LABELS = {
  NEW: 'New request',
  UNDER_REVIEW: 'Under review',
  INFO_REQUESTED: 'More information requested',
  QUOTATION_PREPARED: 'Quotation prepared',
  QUOTE_SENT: 'Quotation sent',
  REVISION_REQUESTED: 'Revision requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CONVERTED: 'Converted to order',
  CANCELLED: 'Cancelled',
}

const ADMIN_TRANSITIONS = {
  NEW: ['UNDER_REVIEW', 'INFO_REQUESTED', 'REJECTED', 'CANCELLED'],
  UNDER_REVIEW: ['INFO_REQUESTED', 'REJECTED', 'CANCELLED'],
  INFO_REQUESTED: ['UNDER_REVIEW', 'REJECTED', 'CANCELLED'],
  QUOTATION_PREPARED: ['UNDER_REVIEW', 'INFO_REQUESTED', 'REJECTED', 'CANCELLED'],
  QUOTE_SENT: ['REJECTED', 'CANCELLED'],
  REVISION_REQUESTED: ['UNDER_REVIEW', 'REJECTED', 'CANCELLED'],
  APPROVED: ['CANCELLED'],
}

function isCodeCollision(error) {
  return (
    error?.code === 'P2002' &&
    JSON.stringify(error.meta?.target ?? '').toLowerCase().includes('code')
  )
}

function statusLabel(status) {
  return STATUS_LABELS[status] ?? status
}

function assertEventDate(shop, iso) {
  const date = isoToDate(iso)
  if (!date) throw ApiError.badRequest('INVALID_EVENT_DATE', 'Choose a valid event date.')
  const today = todayISO(shop.timezone)
  if (iso < today) throw ApiError.badRequest('EVENT_IN_PAST', 'The event date has already passed.')
  const cakeConfig = normalizeCustomCakeConfig(shop.settings)
  const leadDays = Math.max(cakeConfig.leadDays ?? 0, shop.preparationLeadDays ?? 0)
  const earliest = addDaysISO(today, leadDays)
  if (iso < earliest) {
    throw ApiError.badRequest(
      'EVENT_TOO_SOON',
      `Custom cakes need at least ${leadDays} days. The earliest event date is ${earliest}.`,
      { suggestions: [`Choose ${earliest} or later.`] },
    )
  }
  const latest = addDaysISO(today, shop.maxAdvanceDays)
  if (iso > latest) {
    throw ApiError.badRequest(
      'EVENT_TOO_FAR',
      `Custom cakes can be booked up to ${shop.maxAdvanceDays} days ahead.`,
      { suggestions: [`Choose ${latest} or earlier.`] },
    )
  }
  return date
}

async function resolvePickup(
  shop,
  pickup,
  client,
  { checkCapacity = true, lock = false, excludeRequestId = null } = {},
) {
  const dateISO = pickup?.date
  const windowId = pickup?.windowId
  const date = isoToDate(dateISO)
  if (!date) throw ApiError.badRequest('INVALID_PICKUP_DATE', 'Choose a valid pickup date.')

  const today = todayISO(shop.timezone)
  const earliest = addDaysISO(today, shop.preparationLeadDays)
  const latest = addDaysISO(today, shop.maxAdvanceDays)
  if (dateISO < earliest) {
    throw ApiError.badRequest(
      'PICKUP_TOO_SOON',
      `The earliest pickup date is ${earliest} (${shop.preparationLeadDays} days' notice).`,
    )
  }
  if (dateISO > latest) {
    throw ApiError.badRequest(
      'PICKUP_TOO_FAR',
      `Pickup can be booked up to ${shop.maxAdvanceDays} days ahead.`,
    )
  }
  const holidays = await holidayDateSet(shop.id, earliest, latest)
  assertShopOpen(shop, dateISO, holidays, {
    code: 'PICKUP_CLOSED',
    label: 'Custom cake pickup',
  })

  if (!checkCapacity) {
    const window = await client.pickupWindow.findFirst({
      where: { id: windowId, shopId: shop.id, isActive: true },
    })
    if (!window) {
      throw ApiError.badRequest('PICKUP_WINDOW_NOT_FOUND', 'That pickup window is not available.')
    }
    return { date, dateISO, window }
  }

  // Slot and day capacity, date overrides and expired holds are all handled by
  // the shared pickup policy so custom cakes compete for the same slots.
  const slot = await assertPickupCapacity(client, shop, {
    dateISO,
    windowId,
    lock,
    label: 'Custom cake pickup',
    excludeRequestId,
  })
  return { date: slot.date, dateISO: slot.dateISO, window: slot.window }
}

function assertQuotationAmounts(items, advancePaise) {
  const totalPaise = items.reduce((sum, item) => sum + item.amountPaise, 0)
  if (totalPaise <= 0) {
    throw ApiError.badRequest('QUOTE_EMPTY', 'Add at least one priced quotation line.')
  }
  if (advancePaise <= 0 || advancePaise > totalPaise) {
    throw ApiError.badRequest(
      'INVALID_ADVANCE',
      'The advance must be at least ₹1 and no more than the quotation total.',
    )
  }
  return totalPaise
}

function quoteValidity(iso) {
  const date = isoToDate(iso)
  if (!date) throw ApiError.badRequest('INVALID_QUOTE_DATE', 'Choose a valid quotation expiry date.')
  const expiresAt = new Date(`${iso}T23:59:59.999Z`)
  if (expiresAt <= new Date()) {
    throw ApiError.badRequest('QUOTE_DATE_PAST', 'The quotation must remain valid for at least today.')
  }
  return expiresAt
}

export async function createCustomRequest(shop, payload, account = null) {
  if (shop.customCakeRequestsEnabled === false) {
    throw ApiError.badRequest(
      'CUSTOM_REQUESTS_PAUSED',
      'This bakery has paused custom cake requests right now.',
    )
  }
  if (shop.checkoutMode === 'DELIVERY_ONLY') {
    throw ApiError.badRequest(
      'CUSTOM_REQUESTS_UNAVAILABLE',
      'Custom cakes are arranged by studio pickup, and pickup is currently closed.',
    )
  }

  const eventDate = assertEventDate(shop, payload.eventDate)
  // Early check without capacity; the transaction below checks capacity again
  // under the slot lock so two last-slot requests cannot both pass.
  const pickupPreview = await resolvePickup(shop, payload.pickup, prisma, {
    checkCapacity: false,
  })
  if (pickupPreview.dateISO > payload.eventDate) {
    throw ApiError.badRequest('PICKUP_AFTER_EVENT', 'Pickup cannot be after the event date.')
  }
  if (pickupPreview.dateISO < addDaysISO(payload.eventDate, -1)) {
    throw ApiError.badRequest(
      'PICKUP_DATE_NOT_ALLOWED',
      'Choose pickup on the event day or one day before.',
      {
        suggestions: [
          'Pick the event day or the day before it.',
          'Change the event date if neither day works.',
        ],
      },
    )
  }
  if (payload.budgetMinPaise > payload.budgetMaxPaise) {
    throw ApiError.badRequest('INVALID_BUDGET', 'The minimum budget cannot exceed the maximum.')
  }

  if (payload.images.length) {
    const [entitlements, usage] = await Promise.all([
      getShopEntitlements(shop.id),
      getShopUsage(shop.id),
    ])
    const incomingBytes = payload.images.reduce(
      (total, image) => total + Math.floor(String(image.dataUrl ?? '').length * 0.75),
      0,
    )
    const incomingMb = Math.ceil(incomingBytes / (1024 * 1024))
    assertLimit(
      entitlements,
      'storage_mb',
      usage.storageMb + incomingMb,
      'This bakery has reached the reference image storage limit on its plan. Remove old reference images or ask the platform team to upgrade.',
    )
  }

  let code = makeRequestCode()
  let images = await saveCustomRequestImages(payload.images, code)

  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const request = await prisma.$transaction(
          async (tx) => {
            if (!account) {
              throw new ApiError(
                401,
                'ACCOUNT_REQUIRED',
                'Sign in with Google to send your custom cake request.',
              )
            }
            const pickup = await resolvePickup(shop, payload.pickup, tx, { lock: true })
            const phone = payload.customer.phone
            const clash = await tx.customerProfile.findUnique({
              where: { shopId_phone: { shopId: shop.id, phone } },
            })
            if (clash && clash.id !== account.id) {
              throw ApiError.conflict(
                'PHONE_IN_USE',
                'That mobile number is already linked to another customer account.',
              )
            }
            const customer = await tx.customerProfile.update({
              where: { id: account.id },
              data: {
                name: payload.customer.name,
                phone,
                ...(payload.customer.email ? { email: payload.customer.email } : {}),
              },
            })

            return tx.customCakeRequest.create({
              data: {
                code,
                shopId: shop.id,
                customerId: customer.id,
                occasion: payload.occasion,
                eventDate,
                servings: payload.servings,
                size: payload.size,
                shape: payload.shape,
                flavour: payload.flavour,
                egg: payload.egg,
                dietary: payload.dietary || null,
                theme: payload.theme,
                colours: payload.colours,
                tiers: payload.tiers,
                message: payload.message || null,
                description: payload.description || '',
                budgetMinPaise: payload.budgetMinPaise,
                budgetMaxPaise: payload.budgetMaxPaise,
                pickupDate: pickup.date,
                pickupWindow: pickup.window.label,
                notes: payload.notes || null,
                images: { create: images },
                events: {
                  create: {
                    status: 'NEW',
                    note: 'Custom cake brief received.',
                  },
                },
              },
              include: customRequestInclude,
            })
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 5000,
            timeout: 10000,
          },
        )

        return serializeCustomRequest(request)
      } catch (error) {
        const codeCollision = isCodeCollision(error)
        if (attempt < 2 && (codeCollision || error?.code === 'P2034')) {
          if (codeCollision) {
            await removeUploadedImages(images)
            code = makeRequestCode()
            images = await saveCustomRequestImages(payload.images, code)
          }
          continue
        }
        throw error
      }
    }
  } catch (error) {
    await removeUploadedImages(images)
    throw error
  }

  await removeUploadedImages(images)
  throw ApiError.conflict('REQUEST_BUSY', 'Please try sending your brief again.')
}

export async function findCustomRequestForCustomer(shop, code, phone) {
  const request = await prisma.customCakeRequest.findFirst({
    where: {
      shopId: shop.id,
      code: String(code).trim().toUpperCase(),
      customer: { phone },
    },
    include: customRequestInclude,
  })
  if (!request) {
    throw ApiError.notFound(
      'CUSTOM_REQUEST_NOT_FOUND',
      'No custom cake request matches that code and phone number.',
    )
  }
  return request
}

export async function approveCustomRequest(shop, code, phone) {
  const result = await prisma.$transaction(
    async (tx) => {
      const request = await tx.customCakeRequest.findFirst({
        where: {
          shopId: shop.id,
          code: String(code).trim().toUpperCase(),
          customer: { phone },
        },
        include: customRequestInclude,
      })
      if (!request) {
        throw ApiError.notFound(
          'CUSTOM_REQUEST_NOT_FOUND',
          'No custom cake request matches that code and phone number.',
        )
      }
      if (['REJECTED', 'CANCELLED', 'CONVERTED'].includes(request.status)) {
        throw ApiError.conflict('REQUEST_CLOSED', 'This custom cake request is closed.')
      }

      const quotation = request.quotations.find((item) => item.status === 'SENT')
      if (request.status !== 'QUOTE_SENT' || !quotation) {
        throw ApiError.conflict('NO_ACTIVE_QUOTE', 'There is no quotation waiting for approval.')
      }
      if (new Date(quotation.validUntil) < new Date()) {
        throw ApiError.conflict('QUOTE_EXPIRED', 'This quotation has expired. Ask the studio for a fresh one.')
      }

      const approvedAt = new Date()
      await tx.quotation.update({
        where: { id: quotation.id },
        data: { status: 'APPROVED', approvedAt },
      })
      await tx.customCakeRequest.update({
        where: { id: request.id },
        data: { status: 'APPROVED' },
      })
      await tx.customRequestEvent.create({
        data: {
          requestId: request.id,
          status: 'APPROVED',
          note: `Quotation v${quotation.version} approved by the customer.`,
        },
      })
      await tx.auditLog.create({
        data: {
          shopId: shop.id,
          action: 'custom_request.approved',
          entity: 'custom_request',
          entityId: request.id,
          metadata: { code: request.code, quotationVersion: quotation.version },
        },
      })

      return tx.customCakeRequest.findUnique({
        where: { id: request.id },
        include: customRequestInclude,
      })
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 10000 },
  )

  return serializeCustomRequest(result)
}

export async function requestCustomRequestRevision(shop, code, phone, note) {
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.customCakeRequest.findFirst({
      where: {
        shopId: shop.id,
        code: String(code).trim().toUpperCase(),
        customer: { phone },
      },
      include: customRequestInclude,
    })
    if (!request) {
      throw ApiError.notFound(
        'CUSTOM_REQUEST_NOT_FOUND',
        'No custom cake request matches that code and phone number.',
      )
    }
    if (['REJECTED', 'CANCELLED', 'CONVERTED', 'APPROVED'].includes(request.status)) {
      throw ApiError.conflict('REQUEST_CLOSED', 'This request can no longer be revised.')
    }

    const quotation = request.quotations.find((item) => item.status === 'SENT')
    if (request.status !== 'QUOTE_SENT' || !quotation) {
      throw ApiError.conflict('NO_ACTIVE_QUOTE', 'There is no quotation to revise.')
    }

    await tx.quotation.update({
      where: { id: quotation.id },
      data: { status: 'REJECTED' },
    })
    await tx.customCakeRequest.update({
      where: { id: request.id },
      data: { status: 'REVISION_REQUESTED', revisionNote: note },
    })
    await tx.customRequestEvent.create({
      data: {
        requestId: request.id,
        status: 'REVISION_REQUESTED',
        note,
      },
    })
    await tx.auditLog.create({
      data: {
        shopId: shop.id,
        action: 'custom_request.revision_requested',
        entity: 'custom_request',
        entityId: request.id,
        metadata: { code: request.code, quotationVersion: quotation.version, note },
      },
    })

    return tx.customCakeRequest.findUnique({
      where: { id: request.id },
      include: customRequestInclude,
    })
  })

  return serializeCustomRequest(result)
}

export async function rejectCustomRequest(shop, code, phone, note = '') {
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.customCakeRequest.findFirst({
      where: {
        shopId: shop.id,
        code: String(code).trim().toUpperCase(),
        customer: { phone },
      },
      include: customRequestInclude,
    })
    if (!request) {
      throw ApiError.notFound(
        'CUSTOM_REQUEST_NOT_FOUND',
        'No custom cake request matches that code and phone number.',
      )
    }
    if (['REJECTED', 'CANCELLED', 'CONVERTED'].includes(request.status)) {
      throw ApiError.conflict('REQUEST_CLOSED', 'This custom cake request is already closed.')
    }

    const quotation = request.quotations.find((item) => item.status === 'SENT')
    if (quotation) {
      await tx.quotation.update({
        where: { id: quotation.id },
        data: { status: 'REJECTED' },
      })
    }
    await tx.customCakeRequest.update({
      where: { id: request.id },
      data: { status: 'REJECTED', revisionNote: note || null },
    })
    await tx.customRequestEvent.create({
      data: {
        requestId: request.id,
        status: 'REJECTED',
        note: note || 'Quotation declined by the customer.',
      },
    })
    await tx.auditLog.create({
      data: {
        shopId: shop.id,
        action: 'custom_request.rejected_by_customer',
        entity: 'custom_request',
        entityId: request.id,
        metadata: { code: request.code, note: note || null },
      },
    })

    return tx.customCakeRequest.findUnique({
      where: { id: request.id },
      include: customRequestInclude,
    })
  })

  return serializeCustomRequest(result)
}

export async function listCustomRequests(shop, query) {
  const { page, limit, status, q, from, to } = query
  const where = {
    shopId: shop.id,
    ...(status ? { status } : {}),
    ...(from || to
      ? {
          createdAt: {
            ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
            ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { occasion: { contains: q, mode: 'insensitive' } },
            { customer: { name: { contains: q, mode: 'insensitive' } } },
            { customer: { phone: { contains: q } } },
          ],
        }
      : {}),
  }

  const [requests, total] = await Promise.all([
    prisma.customCakeRequest.findMany({
      where,
      include: customRequestInclude,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.customCakeRequest.count({ where }),
  ])

  return {
    requests: requests.map((request) => serializeCustomRequest(request, { includeDrafts: true })),
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  }
}

export async function getAdminCustomRequest(shop, code) {
  const request = await prisma.customCakeRequest.findFirst({
    where: { shopId: shop.id, code: String(code).trim().toUpperCase() },
    include: customRequestInclude,
  })
  if (!request) throw ApiError.notFound('CUSTOM_REQUEST_NOT_FOUND', 'That request does not exist.')
  return serializeCustomRequest(request, { includeDrafts: true })
}

export async function updateAdminRequestStatus(shop, code, status, note, user, ip) {
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.customCakeRequest.findFirst({
      where: { shopId: shop.id, code: String(code).trim().toUpperCase() },
      include: customRequestInclude,
    })
    if (!request) throw ApiError.notFound('CUSTOM_REQUEST_NOT_FOUND', 'That request does not exist.')

    const allowed = ADMIN_TRANSITIONS[request.status] ?? []
    if (!allowed.includes(status)) {
      throw ApiError.conflict(
        'INVALID_STATUS_TRANSITION',
        `A request that is ${statusLabel(request.status).toLowerCase()} cannot move to ${statusLabel(status).toLowerCase()}.`,
      )
    }
    if (['INFO_REQUESTED', 'REJECTED', 'CANCELLED'].includes(status) && !note) {
      throw ApiError.badRequest('NOTE_REQUIRED', 'Add a short note explaining this change.')
    }

    if (['REJECTED', 'CANCELLED'].includes(status)) {
      await tx.quotation.updateMany({
        where: { requestId: request.id, status: { in: ['DRAFT', 'SENT'] } },
        data: { status: 'REJECTED' },
      })
    }

    await tx.customCakeRequest.update({
      where: { id: request.id },
      data: {
        status,
        ...(note ? { adminNote: note } : {}),
      },
    })
    await tx.customRequestEvent.create({
      data: {
        requestId: request.id,
        status,
        note: note || null,
        actorUserId: user.id,
      },
    })
    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        shopId: shop.id,
        action: 'custom_request.status_changed',
        entity: 'custom_request',
        entityId: request.id,
        metadata: { code: request.code, from: request.status, to: status, note: note || null },
        ip,
      },
    })

    return tx.customCakeRequest.findUnique({
      where: { id: request.id },
      include: customRequestInclude,
    })
  })

  return serializeCustomRequest(result, { includeDrafts: true })
}

export async function createQuotation(shop, code, payload, user, ip) {
  const totalPaise = assertQuotationAmounts(payload.items, payload.advancePaise)
  const validUntil = quoteValidity(payload.validUntil)

  const result = await prisma.$transaction(
    async (tx) => {
      const request = await tx.customCakeRequest.findFirst({
        where: { shopId: shop.id, code: String(code).trim().toUpperCase() },
        include: customRequestInclude,
      })
      if (!request) throw ApiError.notFound('CUSTOM_REQUEST_NOT_FOUND', 'That request does not exist.')
      if (['APPROVED', 'CONVERTED', 'REJECTED', 'CANCELLED'].includes(request.status)) {
        throw ApiError.conflict('REQUEST_CLOSED', 'This custom cake request can no longer be quoted.')
      }

      if (payload.send) {
        await tx.quotation.updateMany({
          where: { requestId: request.id, status: { in: ['DRAFT', 'SENT'] } },
          data: { status: 'SUPERSEDED' },
        })
      }

      const latest = await tx.quotation.aggregate({
        where: { requestId: request.id },
        _max: { version: true },
      })
      const version = (latest._max.version ?? 0) + 1
      const quotation = await tx.quotation.create({
        data: {
          requestId: request.id,
          version,
          status: payload.send ? 'SENT' : 'DRAFT',
          totalPaise,
          advancePaise: payload.advancePaise,
          notes: payload.notes || null,
          validUntil,
          items: {
            create: payload.items.map((item, position) => ({
              label: item.label,
              amountPaise: item.amountPaise,
              position,
            })),
          },
        },
      })

      const requestStatus = payload.send
        ? 'QUOTE_SENT'
        : ['NEW', 'UNDER_REVIEW', 'INFO_REQUESTED', 'REVISION_REQUESTED'].includes(request.status)
          ? 'QUOTATION_PREPARED'
          : request.status

      await tx.customCakeRequest.update({
        where: { id: request.id },
        data: {
          status: requestStatus,
          adminNote: payload.notes || request.adminNote,
        },
      })
      await tx.customRequestEvent.create({
        data: {
          requestId: request.id,
          status: requestStatus,
          note: payload.send
            ? `Quotation v${version} sent to the customer.`
            : `Quotation v${version} prepared as a draft.`,
          actorUserId: user.id,
        },
      })
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          shopId: shop.id,
          action: payload.send ? 'custom_request.quotation_sent' : 'custom_request.quotation_drafted',
          entity: 'quotation',
          entityId: quotation.id,
          metadata: { code: request.code, version, totalPaise, advancePaise: payload.advancePaise },
          ip,
        },
      })

      return tx.customCakeRequest.findUnique({
        where: { id: request.id },
        include: customRequestInclude,
      })
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5000, timeout: 10000 },
  )

  return serializeCustomRequest(result, { includeDrafts: true })
}

export async function sendDraftQuotation(shop, code, quotationId, user, ip) {
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.customCakeRequest.findFirst({
      where: { shopId: shop.id, code: String(code).trim().toUpperCase() },
      include: customRequestInclude,
    })
    if (!request) throw ApiError.notFound('CUSTOM_REQUEST_NOT_FOUND', 'That request does not exist.')
    if (['APPROVED', 'CONVERTED', 'REJECTED', 'CANCELLED'].includes(request.status)) {
      throw ApiError.conflict('REQUEST_CLOSED', 'This custom cake request can no longer be quoted.')
    }

    const quotation = request.quotations.find((item) => item.id === quotationId)
    if (!quotation) throw ApiError.notFound('QUOTATION_NOT_FOUND', 'That quotation does not exist.')
    if (quotation.status !== 'DRAFT') {
      throw ApiError.conflict('QUOTATION_NOT_DRAFT', 'Only a draft quotation can be sent.')
    }
    if (new Date(quotation.validUntil) < new Date()) {
      throw ApiError.conflict('QUOTE_EXPIRED', 'This draft has expired. Create a fresh version.')
    }

    await tx.quotation.updateMany({
      where: {
        requestId: request.id,
        id: { not: quotation.id },
        status: { in: ['DRAFT', 'SENT'] },
      },
      data: { status: 'SUPERSEDED' },
    })
    await tx.quotation.update({
      where: { id: quotation.id },
      data: { status: 'SENT', issuedAt: new Date() },
    })
    await tx.customCakeRequest.update({
      where: { id: request.id },
      data: { status: 'QUOTE_SENT' },
    })
    await tx.customRequestEvent.create({
      data: {
        requestId: request.id,
        status: 'QUOTE_SENT',
        note: `Quotation v${quotation.version} sent to the customer.`,
        actorUserId: user.id,
      },
    })
    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        shopId: shop.id,
        action: 'custom_request.quotation_sent',
        entity: 'quotation',
        entityId: quotation.id,
        metadata: { code: request.code, version: quotation.version },
        ip,
      },
    })

    return tx.customCakeRequest.findUnique({
      where: { id: request.id },
      include: customRequestInclude,
    })
  })

  return serializeCustomRequest(result, { includeDrafts: true })
}

function optionSnapshot(request, quotation) {
  return [
    { optionName: 'Occasion', values: [{ label: request.occasion || 'Custom cake' }] },
    {
      optionName: 'Size & shape',
      values: [{ label: [request.size, request.shape].filter(Boolean).join(' · ') }],
    },
    {
      optionName: 'Flavour',
      values: [{ label: [request.flavour, request.egg].filter(Boolean).join(' · ') }],
    },
    {
      optionName: 'Design',
      values: [
        {
          label: [request.theme, ...(request.colours ?? [])].filter(Boolean).join(' · '),
        },
      ],
    },
    { optionName: 'Quotation', values: [{ label: `Version ${quotation.version}` }] },
    { optionName: 'Pickup', values: [{ label: request.pickupWindow || 'Studio pickup' }] },
  ]
}

export async function convertCustomRequest(shop, code, payload, user, ip) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const result = await prisma.$transaction(
        async (tx) => {
          const request = await tx.customCakeRequest.findFirst({
            where: { shopId: shop.id, code: String(code).trim().toUpperCase() },
            include: customRequestInclude,
          })
          if (!request) {
            throw ApiError.notFound('CUSTOM_REQUEST_NOT_FOUND', 'That request does not exist.')
          }
          if (request.orderId) {
            throw ApiError.conflict('REQUEST_ALREADY_CONVERTED', 'This request already has an order.')
          }
          if (request.status !== 'APPROVED') {
            throw ApiError.conflict(
              'REQUEST_NOT_APPROVED',
              'The customer must approve the quotation before conversion.',
            )
          }
          const quotation = request.quotations.find((item) => item.status === 'APPROVED')
          if (!quotation) {
            throw ApiError.conflict('APPROVED_QUOTE_NOT_FOUND', 'No approved quotation was found.')
          }
          if (!request.customerId || !request.customer) {
            throw ApiError.conflict('CUSTOMER_MISSING', 'This request has no customer record.')
          }
          if (!request.pickupDate || !request.pickupWindow) {
            throw ApiError.conflict('PICKUP_MISSING', 'Add a pickup date and window before converting.')
          }
          if (payload.paymentChoice === 'FULL' && !shop.allowFullPayment) {
            throw ApiError.badRequest(
              'FULL_PAYMENT_DISABLED',
              'This bakery requires the advance payment option.',
            )
          }

          const pickupWindow = await tx.pickupWindow.findFirst({
            where: {
              shopId: shop.id,
              isActive: true,
              OR: [{ id: request.pickupWindow }, { label: request.pickupWindow }],
            },
            orderBy: { position: 'asc' },
          })
          if (!pickupWindow) {
            throw ApiError.conflict(
              'PICKUP_WINDOW_NOT_FOUND',
              'The requested pickup window is no longer available.',
            )
          }
          const pickup = await resolvePickup(
            shop,
            { date: request.pickupDate.toISOString().slice(0, 10), windowId: pickupWindow.id },
            tx,
            { lock: true, excludeRequestId: request.id },
          )

          const paymentKind = payload.paymentChoice === 'FULL' ? 'FULL' : 'ADVANCE'
          const paymentAmount =
            paymentKind === 'FULL' ? quotation.totalPaise : quotation.advancePaise
          if (paymentAmount <= 0) {
            throw ApiError.conflict(
              'INVALID_PAYMENT_AMOUNT',
              'This quotation has no advance amount. Create a revised quotation before converting.',
            )
          }
          const paymentReference = makePaymentReference()
          const orderCode = makeOrderCode()
          const customer = request.customer

          const order = await tx.order.create({
            data: {
              code: orderCode,
              shopId: shop.id,
              customerId: customer.id,
              customerName: customer.name,
              customerPhone: customer.phone,
              customerEmail: customer.email,
              status: 'PAYMENT_REVIEW',
              paymentStatus: 'PENDING',
              fulfilment: 'PICKUP',
              subtotalPaise: quotation.totalPaise,
              discountPaise: 0,
              deliveryFeePaise: 0,
              totalPaise: quotation.totalPaise,
              advancePaise: quotation.advancePaise,
              paidPaise: 0,
              balancePaise: quotation.totalPaise,
              notes: `Custom cake request ${request.code}.${quotation.notes ? ` ${quotation.notes}` : ''}`,
              pickupDate: pickup.date,
              pickupWindowId: pickup.window.id,
              pickupInstructions: request.notes || null,
              items: {
                create: {
                  productId: null,
                  name: `Custom cake — ${request.occasion || 'bespoke design'}`,
                  slug: `custom-${request.code.toLowerCase()}`,
                  imageUrl: request.images[0]?.url || null,
                  optionsSnapshot: optionSnapshot(request, quotation),
                  quantity: 1,
                  unitPricePaise: quotation.totalPaise,
                  totalPaise: quotation.totalPaise,
                  message: request.message || null,
                  notes: [request.description, request.dietary, request.notes]
                    .filter(Boolean)
                    .join('\n'),
                },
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
                  note: `Created from approved custom cake request ${request.code} (quotation v${quotation.version}). Payment proof is awaited.`,
                  changedByUserId: user.id,
                },
              },
            },
            include: orderInclude,
          })

          await createPickupReservation(tx, shop, {
            pickupDate: pickup.date,
            windowId: pickup.window.id,
            orderId: order.id,
          })
          await tx.customCakeRequest.update({
            where: { id: request.id },
            data: { status: 'CONVERTED', orderId: order.id },
          })
          await tx.customRequestEvent.create({
            data: {
              requestId: request.id,
              status: 'CONVERTED',
              note: `Converted to order ${order.code} using approved quotation v${quotation.version}.`,
              actorUserId: user.id,
            },
          })
          await tx.auditLog.create({
            data: {
              actorUserId: user.id,
              shopId: shop.id,
              action: 'custom_request.converted',
              entity: 'custom_request',
              entityId: request.id,
              metadata: {
                code: request.code,
                orderCode: order.code,
                quotationVersion: quotation.version,
                paymentKind,
                paymentAmount,
              },
              ip,
            },
          })

          const updated = await tx.customCakeRequest.findUnique({
            where: { id: request.id },
            include: customRequestInclude,
          })

          return {
            request: serializeCustomRequest(updated, { includeDrafts: true }),
            order: serializeOrder(order),
            payment: {
              reference: paymentReference,
              kind: paymentKind,
              amountPaise: paymentAmount,
              upiUri: buildUpiUri({
                upiId: shop.upiId,
                payeeName: shop.upiName || shop.name,
                amountPaise: paymentAmount,
                note: `${shop.name} ${order.code}`,
                reference: paymentReference,
              }),
            },
          }
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5000,
          timeout: 10000,
        },
      )

      return result
    } catch (error) {
      if (attempt < 2 && (isCodeCollision(error) || error?.code === 'P2034')) continue
      throw error
    }
  }

  throw ApiError.conflict('ORDER_BUSY', 'The order could not be created. Please try again.')
}
