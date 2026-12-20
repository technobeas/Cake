import { createHmac, timingSafeEqual } from 'node:crypto'
import { resolveTxt } from 'node:dns/promises'
import { env } from '../config/env.js'
import { normalizeCustomDomain } from './domains.js'

export const DOMAIN_VERIFICATION_PREFIX = '_atelier-verify'
const VALUE_PREFIX = 'atelier-verify='

/**
 * The token is derived from the shop, its domain and the server secret, so it
 * stays stable across restarts without a separate column and cannot be guessed
 * by another tenant. Changing the domain changes the expected record.
 */
export function verificationToken(shopId, domain) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`${shopId}:${normalizeCustomDomain(domain)}`)
    .digest('hex')
    .slice(0, 32)
}

export function verificationRecord(shopId, domain) {
  const normalized = normalizeCustomDomain(domain)
  return {
    type: 'TXT',
    host: `${DOMAIN_VERIFICATION_PREFIX}.${normalized}`,
    value: `${VALUE_PREFIX}${verificationToken(shopId, normalized)}`,
  }
}

export function txtRecordMatches(values, expected) {
  const target = Buffer.from(String(expected ?? '').trim())
  if (!target.length) return false
  return (values ?? []).some((value) => {
    const candidate = Buffer.from(String(value ?? '').trim())
    return candidate.length === target.length && timingSafeEqual(candidate, target)
  })
}

/**
 * DNS failures (NXDOMAIN, timeouts, missing records) mean "not verified yet",
 * never an exception that hides the real reason from the platform operator.
 */
export async function lookupTxtRecords(host, resolver = resolveTxt) {
  try {
    const records = await resolver(host)
    return records.map((chunks) => chunks.join(''))
  } catch {
    return []
  }
}
