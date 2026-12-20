import { tenantStorageKey } from '../../lib/tenant'

const REFERRAL_KEY = 'atelier.pendingReferralCode'
const URL_KEYS = ['ref', 'referral', 'referralCode']

function normalizeCode(value) {
  return String(value ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 40)
}

function referralCodeFromUrl(search = window.location.search) {
  try {
    const params = new URLSearchParams(search)
    for (const key of URL_KEYS) {
      const code = normalizeCode(params.get(key))
      if (code) return code
    }
  } catch {
    // ignore malformed query strings
  }
  return ''
}

export function rememberReferralCode(code) {
  const normalized = normalizeCode(code)
  if (!normalized) return ''
  try {
    localStorage.setItem(tenantStorageKey(REFERRAL_KEY), normalized)
  } catch {
    // storage can be blocked in private modes; the URL still carries the code
  }
  return normalized
}

export function captureReferralCodeFromUrl() {
  const code = referralCodeFromUrl()
  if (code) rememberReferralCode(code)
  return code
}

export function pendingReferralCode() {
  const fromUrl = referralCodeFromUrl()
  if (fromUrl) return rememberReferralCode(fromUrl)
  try {
    return normalizeCode(localStorage.getItem(tenantStorageKey(REFERRAL_KEY)))
  } catch {
    return ''
  }
}

export function clearPendingReferralCode() {
  try {
    localStorage.removeItem(tenantStorageKey(REFERRAL_KEY))
  } catch {
    // ignore storage failures
  }
}
