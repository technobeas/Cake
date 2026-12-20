import { readJSON, writeJSON } from '../../design-system/utilities/storage'
import { formatLongDate } from '../../design-system/utilities/dates'
import { assetUrl, shopApi } from './api'
import { customerApi } from './customerApi'
import { rememberOrderPhone } from './orderAccess'

const REQUESTS_KEY = 'atelier.customRequests.v2'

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
  const request = mapApiCustomRequest(await customerApi.createCustomRequest(payload))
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

export async function approveQuotation(code) {
  const request = mapApiCustomRequest(
    await shopApi.approveCustomRequest(code, requestPhone(code)),
  )
  rememberCustomRequest(request, request.customer?.phone)
  return request
}

export async function requestRevision(code, note) {
  const request = mapApiCustomRequest(
    await shopApi.requestCustomRequestRevision(code, requestPhone(code), note),
  )
  rememberCustomRequest(request, request.customer?.phone)
  return request
}

export async function rejectQuotation(code, note) {
  const request = mapApiCustomRequest(
    await shopApi.rejectCustomRequest(code, requestPhone(code), note),
  )
  rememberCustomRequest(request, request.customer?.phone)
  return request
}

export function formatQuoteValidity(date) {
  return formatLongDate(new Date(date))
}
