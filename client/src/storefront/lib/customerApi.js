import { getShopSlug, tenantStorageKey } from '../../lib/tenant'
import { API_BASE, ApiError } from './api'

const TOKEN_KEY = 'atelier.customerAccessToken'
const UNAUTHORIZED_EVENT = 'atelier:customer-unauthorized'

let accessToken = ''
let tokenSlug = null

function readStoredToken() {
  try {
    return localStorage.getItem(tenantStorageKey(TOKEN_KEY)) || ''
  } catch {
    return ''
  }
}

function ensureTenantToken() {
  const slug = getShopSlug()
  if (slug !== tokenSlug) {
    tokenSlug = slug
    accessToken = readStoredToken()
  }
  return accessToken
}

let refreshPromise = null

export function getCustomerToken() {
  return ensureTenantToken()
}

function setToken(token) {
  accessToken = token || ''
  tokenSlug = getShopSlug()
  try {
    if (accessToken) localStorage.setItem(tenantStorageKey(TOKEN_KEY), accessToken)
    else localStorage.removeItem(tenantStorageKey(TOKEN_KEY))
  } catch {
    // Session storage may be blocked in privacy-restricted browsers.
  }
}

function notifyUnauthorized() {
  setToken('')
  window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
}

async function rawRequest(path, { method = 'GET', body, auth = true } = {}) {
  const token = auth ? ensureTenantToken() : ''
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: {
        'X-Shop-Slug': getShopSlug(),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new ApiError('We could not reach the bakery. Check your connection and try again.')
  }

  const text = await response.text()
  let payload = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = null
  }

  if (!response.ok) {
    throw new ApiError(payload?.error?.message || 'Something went wrong. Please try again.', {
      code: payload?.error?.code,
      status: response.status,
      details: payload?.error?.details,
    })
  }

  return payload
}

async function refreshSession() {
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    const payload = await rawRequest('/auth/customer/refresh', { method: 'POST', auth: false })
    const token = payload?.data?.accessToken
    if (!token) throw new ApiError('Your session has expired.', { status: 401 })
    setToken(token)
    return token
  })().finally(() => {
    refreshPromise = null
  })

  return refreshPromise
}

async function request(path, options = {}, allowRefresh = true) {
  try {
    return await rawRequest(path, options)
  } catch (error) {
    if (error.status !== 401 || options.auth === false) throw error

    if (allowRefresh) {
      try {
        await refreshSession()
      } catch {
        notifyUnauthorized()
        throw error
      }
      return request(path, options, false)
    }

    notifyUnauthorized()
    throw error
  }
}

function query(params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const customerApi = {
  async loginWithGoogle(idToken, referralCode) {
    const body = await rawRequest('/auth/customer/firebase', {
      method: 'POST',
      auth: false,
      body: {
        idToken,
        ...(referralCode ? { referralCode } : {}),
      },
    })
    setToken(body?.data?.accessToken)
    return body.data
  },

  async logout() {
    try {
      await rawRequest('/auth/customer/logout', { method: 'POST', auth: false })
    } finally {
      setToken('')
    }
  },

  async me() {
    const body = await request('/customer/profile')
    return body?.data ?? null
  },

  async updateProfile(payload) {
    const body = await request('/customer/profile', { method: 'PATCH', body: payload })
    return body?.data?.customer ?? null
  },

  async listOrders(page = 1, limit = 10) {
    const body = await request(`/customer/orders${query({ page, limit })}`)
    return { orders: body?.data?.orders ?? [], meta: body?.meta ?? null }
  },

  async listAddresses() {
    const body = await request('/customer/addresses')
    return body?.data?.addresses ?? []
  },

  async createAddress(payload) {
    const body = await request('/customer/addresses', { method: 'POST', body: payload })
    return body?.data?.address ?? null
  },

  async updateAddress(id, payload) {
    const body = await request(`/customer/addresses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    })
    return body?.data?.address ?? null
  },

  async deleteAddress(id) {
    await request(`/customer/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  async setDefaultAddress(id) {
    const body = await request(`/customer/addresses/${encodeURIComponent(id)}/default`, {
      method: 'POST',
    })
    return body?.data?.address ?? null
  },

  async setConsent(type, granted) {
    const body = await request('/customer/consents', {
      method: 'PUT',
      body: { type, granted },
    })
    return body?.data?.consents ?? []
  },

  async listLoyalty(limit = 20) {
    const body = await request(`/customer/loyalty${query({ limit })}`)
    return { ...(body?.data ?? {}), meta: body?.meta ?? null }
  },

  async getReferrals(page = 1, limit = 8) {
    const body = await request(`/customer/referrals${query({ page, limit })}`)
    return { ...(body?.data ?? {}), meta: body?.meta ?? null }
  },

  async applyReferral(code) {
    const body = await request('/customer/referrals/apply', { method: 'POST', body: { code } })
    return body?.data?.referral ?? null
  },

  async requestDeletion(reason) {
    const body = await request('/customer/deletion-request', {
      method: 'POST',
      body: { ...(reason ? { reason } : {}) },
    })
    setToken('')
    return body?.data ?? null
  },

  async listNotifications({ page = 1, limit = 20, unread } = {}) {
    const body = await request(
      `/customer/notifications${query({ page, limit, unread: unread ? 'true' : undefined })}`,
    )
    return { notifications: body?.data?.notifications ?? [], meta: body?.meta ?? null }
  },

  async notificationSummary() {
    const body = await request('/customer/notifications/summary')
    return body?.data ?? { unread: 0, total: 0 }
  },

  async getNotificationPreferences() {
    const body = await request('/customer/notifications/preferences')
    return body?.data ?? { preferences: null, push: { configured: false } }
  },

  async updateNotificationPreferences(payload) {
    const body = await request('/customer/notifications/preferences', {
      method: 'PATCH',
      body: payload,
    })
    return body?.data ?? null
  },

  async markNotificationRead(id) {
    await request(`/customer/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    })
  },

  async markAllNotificationsRead() {
    const body = await request('/customer/notifications/read-all', { method: 'POST' })
    return body?.data?.updated ?? 0
  },

  async clearNotification(id) {
    await request(`/customer/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  async clearAllNotifications() {
    const body = await request('/customer/notifications', { method: 'DELETE' })
    return body?.data?.cleared ?? 0
  },

  async pushKey() {
    const body = await request('/customer/notifications/push/key')
    return body?.data ?? { configured: false, publicKey: null }
  },

  async subscribePush(subscription) {
    const body = await request('/customer/notifications/push/subscribe', {
      method: 'POST',
      body: subscription,
    })
    return body?.data ?? null
  },

  async unsubscribePush(endpoint) {
    const body = await request('/customer/notifications/push/subscribe', {
      method: 'DELETE',
      body: { endpoint },
    })
    return body?.data ?? null
  },

  async calculateCheckout(payload) {
    const body = await request('/checkout/calculate', { method: 'POST', body: payload })
    return body?.data ?? null
  },

  async createPaymentIntent(payload) {
    const body = await request('/checkout/payment-intent', { method: 'POST', body: payload })
    return body?.data ?? null
  },

  async placeOrder(payload) {
    const body = await request('/checkout/place-order', { method: 'POST', body: payload })
    return body?.data ?? null
  },

  async createCustomRequest(payload) {
    const body = await request('/custom-requests', { method: 'POST', body: payload })
    return body?.data?.request ?? null
  },
}

export { UNAUTHORIZED_EVENT }
