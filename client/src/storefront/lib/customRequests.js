import { readJSON, writeJSON } from '../../design-system/utilities/storage'
import { addDays, formatLongDate, toISODate } from '../../design-system/utilities/dates'
import { assetUrl, shopApi } from './api'
import { rememberOrderPhone } from './orderAccess'

const REQUESTS_KEY = 'atelier.customRequests.v2'
const DEMO_KEY = 'atelier.customDemoRequest.v1'

export const DEMO_REQUEST_CODE = 'REQ-2411-0087'

function rupees(paise) {
  return Math.round(Number(paise ?? 0) / 100)
}

function mapQuotation(quotation) {
  if (!quotation) return null
  return {
    id: quotation.id,
    version: quotation.version,
    status: quotation.status,
    issuedAt: quotation.issuedAt,
    validUntil: quotation.validUntil,
    approvedAt: quotation.approvedAt,
    items: (quotation.items ?? []).map((item) => ({
      label: item.label,
      amount: item.amountPaise,
    })),
    total: quotation.totalPaise,
    advance: quotation.advancePaise,
    notes: quotation.notes,
  }
}

export function mapApiCustomRequest(request) {
  if (!request) return null
  const quotation = mapQuotation(request.quotation)
  if (request.order?.code && request.customer?.phone) {
    rememberOrderPhone(request.order.code, request.customer.phone)
  }

  return {
    ...request,
    budgetMin: rupees(request.budget?.minPaise),
    budgetMax: rupees(request.budget?.maxPaise),
    pickupSlot: request.pickup?.window ?? '',
    referenceNames: (request.images ?? []).map(
      (image, index) => image.alt || `Reference ${index + 1}`,
    ),
    imageUrls: (request.images ?? []).map((image) => assetUrl(image.url)).filter(Boolean),
    quotation,
    quotationHistory: (request.quotations ?? []).map(mapQuotation).filter(Boolean),
    timeline: (request.events ?? []).map((event) => ({
      status: event.status,
      at: event.at,
      note: event.note,
    })),
    isDemo: false,
  }
}

export function getCustomRequests() {
  const stored = readJSON(REQUESTS_KEY, [])
  return Array.isArray(stored) ? stored : []
}

function rememberRequest(entry) {
  const requests = getCustomRequests()
  const normalized = String(entry.code ?? '').trim().toUpperCase()
  writeJSON(REQUESTS_KEY, [
    { ...entry, code: normalized },
    ...requests.filter((candidate) => candidate.code !== normalized),
  ])
}

export function getRememberedRequestPhone(code) {
  const normalized = String(code ?? '').trim().toUpperCase()
  return getCustomRequests().find((entry) => entry.code === normalized)?.phone ?? ''
}

export function rememberCustomRequest(request, phone) {
  if (!request?.code || !phone) return
  rememberRequest({
    code: request.code,
    phone,
    occasion: request.occasion,
    createdAt: request.createdAt,
    status: request.status,
  })
}

export async function createCustomRequest(payload) {
  const request = mapApiCustomRequest(await shopApi.createCustomRequest(payload))
  rememberCustomRequest(request, payload.customer.phone)
  return request
}

export async function lookupCustomRequest(code, phone) {
  const request = mapApiCustomRequest(await shopApi.lookupCustomRequest(code, phone))
  rememberCustomRequest(request, phone)
  return request
}

export async function findCustomRequest(code) {
  const normalized = String(code ?? '').trim().toUpperCase()
  if (!normalized) return null
  if (normalized === DEMO_REQUEST_CODE) return getDemoCustomRequest()
  const phone = getRememberedRequestPhone(normalized)
  if (!phone) return null
  try {
    return await lookupCustomRequest(normalized, phone)
  } catch {
    return null
  }
}

function requestPhone(code) {
  const phone = getRememberedRequestPhone(code)
  if (!phone) {
    throw new Error('Enter the mobile number used for this request to continue.')
  }
  return phone
}

function updateDemoRequest(updater) {
  const current = getDemoCustomRequest()
  const updated = updater(current)
  writeJSON(DEMO_KEY, updated)
  return updated
}

export async function approveQuotation(code) {
  if (String(code).toUpperCase() === DEMO_REQUEST_CODE) {
    return updateDemoRequest((current) => {
      if (!current.quotation) return current
      const now = new Date().toISOString()
      return {
        ...current,
        status: 'APPROVED',
        updatedAt: now,
        quotation: { ...current.quotation, status: 'APPROVED', approvedAt: now },
        timeline: [...(current.timeline ?? []), { status: 'APPROVED', at: now }],
      }
    })
  }

  const request = mapApiCustomRequest(
    await shopApi.approveCustomRequest(code, requestPhone(code)),
  )
  rememberCustomRequest(request, request.customer?.phone)
  return request
}

export async function requestRevision(code, note) {
  if (String(code).toUpperCase() === DEMO_REQUEST_CODE) {
    return updateDemoRequest((current) => {
      const now = new Date().toISOString()
      return {
        ...current,
        status: 'REVISION_REQUESTED',
        updatedAt: now,
        revisionNote: note,
        timeline: [...(current.timeline ?? []), { status: 'REVISION_REQUESTED', at: now }],
      }
    })
  }

  const request = mapApiCustomRequest(
    await shopApi.requestCustomRequestRevision(code, requestPhone(code), note),
  )
  rememberCustomRequest(request, request.customer?.phone)
  return request
}

export async function rejectQuotation(code, note) {
  if (String(code).toUpperCase() === DEMO_REQUEST_CODE) {
    return updateDemoRequest((current) => {
      const now = new Date().toISOString()
      return {
        ...current,
        status: 'REJECTED',
        updatedAt: now,
        revisionNote: note || null,
        quotation: current.quotation
          ? { ...current.quotation, status: 'REJECTED' }
          : current.quotation,
        timeline: [...(current.timeline ?? []), { status: 'REJECTED', at: now }],
      }
    })
  }

  const request = mapApiCustomRequest(
    await shopApi.rejectCustomRequest(code, requestPhone(code), note),
  )
  rememberCustomRequest(request, request.customer?.phone)
  return request
}

export function getDemoCustomRequest() {
  const stored = readJSON(DEMO_KEY, null)
  if (stored?.code === DEMO_REQUEST_CODE) return stored

  const now = new Date()
  const created = addDays(now, -5)
  const approvedAt = addDays(now, -1)
  const validUntil = addDays(now, 6)

  return {
    code: DEMO_REQUEST_CODE,
    createdAt: created.toISOString(),
    updatedAt: approvedAt.toISOString(),
    status: 'QUOTE_SENT',
    isDemo: true,
    occasion: 'Anniversary',
    eventDate: toISODate(addDays(now, 18)),
    servings: 30,
    size: '2 kg',
    shape: 'Round',
    flavour: 'Pistachio & rose',
    egg: 'Eggless',
    dietary: 'No nuts in the frosting if possible',
    theme: 'Garden romance',
    colours: ['Champagne', 'Burgundy', 'Sage'],
    tiers: '2',
    message: 'Ten years, still my favourite.',
    description:
      'A two-tier cake with hand-piped roses, a gold-leaf edge and a small cascade of fresh berries. Inspired by our wedding garden in Khandala.',
    budgetMin: 1800,
    budgetMax: 2500,
    pickupDate: toISODate(addDays(now, 18)),
    pickupSlot: 'evening',
    notes: 'Please keep the flowers off the cake for my mother’s slice.',
    referenceNames: ['garden-moodboard.jpg', 'invitation-detail.jpg'],
    imageUrls: [],
    quotation: {
      version: 2,
      status: 'SENT',
      issuedAt: approvedAt.toISOString(),
      validUntil: validUntil.toISOString(),
      items: [
        { label: 'Cake base — 2 kg, eggless', amount: 100000 },
        { label: 'Premium decoration — hand-piped roses', amount: 50000 },
        { label: 'Extra tier', amount: 30000 },
        { label: 'Special design detail', amount: 20000 },
      ],
      total: 200000,
      advance: 60000,
      notes:
        'Quotation includes design consultation, fresh flowers and a keepsake box. The final pickup slot will be reserved once the advance is approved.',
    },
    quotationHistory: [],
    timeline: [
      { status: 'NEW', at: created.toISOString() },
      { status: 'UNDER_REVIEW', at: addDays(created, 1).toISOString() },
      { status: 'QUOTE_SENT', at: approvedAt.toISOString() },
    ],
  }
}

export function formatQuoteValidity(date) {
  return formatLongDate(new Date(date))
}
