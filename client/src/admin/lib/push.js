import { adminApi } from './adminApi'

const SW_PATH = '/sw.js'

export function adminPushSupport() {
  if (typeof window === 'undefined') return { supported: false, reason: 'UNSUPPORTED' }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { supported: false, reason: 'UNSUPPORTED' }
  }
  if (!('Notification' in window)) return { supported: false, reason: 'UNSUPPORTED' }
  if (!window.isSecureContext) return { supported: false, reason: 'INSECURE' }
  return { supported: true, permission: Notification.permission }
}

function applicationServerKey(publicKey) {
  const padding = '='.repeat((4 - (publicKey.length % 4)) % 4)
  const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}

async function serviceWorkerRegistration() {
  const registration = await navigator.serviceWorker.register(SW_PATH, { scope: '/' })
  if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' })
  return registration
}

function serializeSubscription(subscription) {
  const json = subscription.toJSON()
  return {
    endpoint: json.endpoint,
    keys: {
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
    },
  }
}

export async function currentAdminPushPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export async function enableAdminPush() {
  const support = adminPushSupport()
  if (!support.supported) {
    if (support.reason === 'INSECURE') {
      throw new Error('Browser notifications need a secure (https) connection.')
    }
    throw new Error('This browser does not support notification pop-ups.')
  }

  const configuration = await adminApi.getPushConfiguration()
  if (!configuration.configured || !configuration.publicKey) {
    const error = new Error('Browser push is not configured on this studio yet.')
    error.code = 'PUSH_NOT_CONFIGURED'
    throw error
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    const error = new Error('Notification permission was not granted.')
    error.code = 'PUSH_PERMISSION_DENIED'
    throw error
  }

  const registration = await serviceWorkerRegistration()
  await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey(configuration.publicKey),
    }))

  await adminApi.subscribeAdminPush(serializeSubscription(subscription))
  return subscription
}

export async function disableAdminPush() {
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return false
  await adminApi.unsubscribeAdminPush(subscription.endpoint).catch(() => {})
  await subscription.unsubscribe().catch(() => {})
  return true
}

export async function currentAdminPushSubscription() {
  if (!adminPushSupport().supported) return null
  const registration = await navigator.serviceWorker.getRegistration('/')
  return registration?.pushManager.getSubscription() ?? null
}
