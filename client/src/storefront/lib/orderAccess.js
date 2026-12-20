import { readJSON, writeJSON } from '../../design-system/utilities/storage'
import { tenantStorageKey } from '../../lib/tenant'

const KEY = 'atelier.orderPhones.v1'
const SUMMARIES_KEY = 'atelier.orderSummaries.v1'

const phonesKey = () => tenantStorageKey(KEY)
const summariesKey = () => tenantStorageKey(SUMMARIES_KEY)

function normalizePhone(phone) {
  return String(phone ?? '').replace(/\D/g, '').slice(-10)
}

export function rememberOrderPhone(code, phone) {
  if (!code || !phone) return
  const phones = readJSON(phonesKey(), {}) ?? {}
  phones[String(code).toUpperCase()] = normalizePhone(phone)
  writeJSON(phonesKey(), phones)
}

export function findOrderPhone(code) {
  if (!code) return ''
  const phones = readJSON(phonesKey(), {}) ?? {}
  return phones[String(code).toUpperCase()] ?? ''
}

export function forgetOrderPhone(code) {
  if (!code) return
  const phones = readJSON(phonesKey(), {}) ?? {}
  delete phones[String(code).toUpperCase()]
  writeJSON(phonesKey(), phones)
}

export function rememberOrderSummary(summary) {
  if (!summary?.code) return
  const existing = getRememberedOrderSummaries().filter(
    (entry) => entry.code !== summary.code,
  )
  writeJSON(
    summariesKey(),
    [{ ...summary, code: String(summary.code).toUpperCase() }, ...existing].slice(0, 10),
  )
}

export function getRememberedOrderSummaries() {
  const summaries = readJSON(summariesKey(), [])
  return Array.isArray(summaries) ? summaries : []
}
