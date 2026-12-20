import { sendNotification, setVapidDetails } from 'web-push'
import { env } from '../../config/env.js'

const publicKey = env.PUSH_VAPID_PUBLIC_KEY?.trim() || ''
const privateKey = env.PUSH_VAPID_PRIVATE_KEY?.trim() || ''
const configured = Boolean(publicKey && privateKey)

if (configured) {
  setVapidDetails(env.PUSH_VAPID_SUBJECT, publicKey, privateKey)
}

export function pushConfigured() {
  return configured
}

export function pushPublicKey() {
  return configured ? publicKey : null
}

function isPrivateIpv4(hostname) {
  const parts = hostname.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return false
  if (parts[0] === 10 || parts[0] === 127) return true
  if (parts[0] === 169 && parts[1] === 254) return true
  if (parts[0] === 192 && parts[1] === 168) return true
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
  if (parts[0] === 0) return true
  return false
}

/**
 * A subscription endpoint is a user-supplied URL the server later POSTs to, so
 * reject loopback and private hosts to keep it from becoming an SSRF probe.
 */
export function isSafePushEndpoint(endpoint) {
  let url
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  const hostname = url.hostname.toLowerCase()
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local')) return false
  if (hostname.endsWith('.internal')) return false
  if (hostname.startsWith('[')) return !/^\[(::1|f[cd][0-9a-f]{2}:|fe80:)/i.test(hostname)
  return !isPrivateIpv4(hostname)
}

/**
 * Returns the delivery outcome instead of throwing so a dead browser endpoint
 * never breaks the in-app inbox. A 404/410 means the subscription is gone.
 */
export async function sendWebPush(subscription, payload) {
  if (!configured) return { ok: false, code: 'PUSH_NOT_CONFIGURED', gone: false }

  try {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 24 },
    )
    return { ok: true }
  } catch (error) {
    const statusCode = Number(error?.statusCode) || 0
    return {
      ok: false,
      code: error?.code || `PUSH_${statusCode || 'FAILED'}`,
      statusCode,
      gone: statusCode === 404 || statusCode === 410,
      transient: statusCode === 429 || statusCode >= 500,
      message: error?.body || error?.message || 'Push delivery failed.',
    }
  }
}
