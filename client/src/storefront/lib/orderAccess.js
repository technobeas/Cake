import { readJSON, writeJSON } from '../../design-system/utilities/storage'

const KEY = 'atelier.orderPhones.v1'
const SUMMARIES_KEY = 'atelier.orderSummaries.v1'

function normalizePhone(phone) {
  return String(phone ?? '').replace(/\D/g, '').slice(-10)
}

export function rememberOrderPhone(code, phone) {
  if (!code || !phone) return
  const phones = readJSON(KEY, {}) ?? {}
  phones[String(code).toUpperCase()] = normalizePhone(phone)
  writeJSON(KEY, phones)
}

export function findOrderPhone(code) {
  if (!code) return ''
  const phones = readJSON(KEY, {}) ?? {}
  return phones[String(code).toUpperCase()] ?? ''
}

export function forgetOrderPhone(code) {
  if (!code) return
  const phones = readJSON(KEY, {}) ?? {}
  delete phones[String(code).toUpperCase()]
  writeJSON(KEY, phones)
}

export function rememberOrderSummary(summary) {
  if (!summary?.code) return
  const existing = getRememberedOrderSummaries().filter(
    (entry) => entry.code !== summary.code,
  )
  writeJSON(
    SUMMARIES_KEY,
    [{ ...summary, code: String(summary.code).toUpperCase() }, ...existing].slice(0, 10),
  )
}

export function getRememberedOrderSummaries() {
  const summaries = readJSON(SUMMARIES_KEY, [])
  return Array.isArray(summaries) ? summaries : []
}
