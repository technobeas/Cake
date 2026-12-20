const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/
const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/
const CUSTOM_DOMAIN_PATTERN =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

export const RESERVED_SUBDOMAINS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'platform',
  'mail',
  'ftp',
  'static',
])

/**
 * Hosts are compared without ports, a trailing dot or a leading `www.`, so the
 * same bakery domain matches whether a customer typed `www.` or not.
 */
export function normalizeHost(host) {
  return String(host ?? '')
    .split(':')[0]
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .replace(/^www\./, '')
}

export function isLocalHost(host) {
  const normalized = normalizeHost(host)
  if (!normalized) return true
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized.endsWith('.localhost') ||
    IPV4_PATTERN.test(normalized)
  )
}

export function normalizeSubdomain(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

export function isValidSubdomain(value) {
  const normalized = normalizeSubdomain(value)
  return (
    normalized.length >= 3 &&
    normalized === String(value ?? '').trim().toLowerCase() &&
    SUBDOMAIN_PATTERN.test(normalized) &&
    !RESERVED_SUBDOMAINS.has(normalized)
  )
}

export function normalizeCustomDomain(value) {
  return normalizeHost(value)
}

export function isValidCustomDomain(value) {
  const normalized = normalizeCustomDomain(value)
  return (
    normalized === String(value ?? '').trim().toLowerCase() &&
    !isLocalHost(normalized) &&
    CUSTOM_DOMAIN_PATTERN.test(normalized)
  )
}

/**
 * `atelier.yourbakery.com` belongs to the `atelier` subdomain. Apex domains and
 * local development hosts resolve only through an explicit custom domain.
 */
export function subdomainFromHost(host) {
  const normalized = normalizeHost(host)
  if (isLocalHost(normalized)) return null
  const labels = normalized.split('.').filter(Boolean)
  if (labels.length < 3) return null
  return labels[0]
}
