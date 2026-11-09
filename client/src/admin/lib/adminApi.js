import { ApiError } from '../../storefront/lib/api'

const API_BASE = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/$/, '')
export const SHOP_SLUG = import.meta.env.VITE_SHOP_SLUG || 'the-cake-atelier'
const TOKEN_KEY = 'atelier.adminAccessToken'
const UNAUTHORIZED_EVENT = 'atelier:admin-unauthorized'

let accessToken = ''
try {
  accessToken = sessionStorage.getItem(TOKEN_KEY) || ''
} catch {
  accessToken = ''
}

let refreshPromise = null

function setToken(token) {
  accessToken = token || ''
  try {
    if (accessToken) sessionStorage.setItem(TOKEN_KEY, accessToken)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Session storage can be unavailable in privacy-restricted browsers.
  }
}

function notifyUnauthorized() {
  setToken('')
  window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
}

async function rawRequest(path, { method = 'GET', body, auth = true } = {}) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: {
        'X-Shop-Slug': SHOP_SLUG,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new ApiError('We could not reach the bakery API. Check your connection and try again.')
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
    const payload = await rawRequest('/auth/refresh', { method: 'POST', auth: false })
    const token = payload?.data?.accessToken
    if (!token) throw new ApiError('Your session has expired. Please sign in again.', { status: 401 })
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

const ROLE_PERMISSIONS = {
  OWNER: ['*'],
  MANAGER: [
    'orders.view',
    'orders.update_status',
    'payments.view',
    'payments.verify',
    'products.view',
    'products.create',
    'products.update',
    'customers.view',
    'customers.manage',
    'custom_cakes.view',
    'custom_cakes.quote',
    'reports.view',
  ],
  ORDER_MANAGER: [
    'orders.view',
    'orders.update_status',
    'payments.view',
    'payments.verify',
    'customers.view',
  ],
  BAKER: ['orders.view', 'kitchen.view', 'kitchen.update'],
  INVENTORY_MANAGER: ['inventory.view', 'inventory.manage'],
  MARKETING: ['customers.view', 'coupons.manage', 'reports.view'],
}

export function membershipPermissions(membership) {
  if (!membership) return []
  const extras = Array.isArray(membership.permissions) ? membership.permissions : []
  return [...new Set([...(ROLE_PERMISSIONS[membership.role] ?? []), ...extras])]
}

export function membershipHasPermission(membership, permission) {
  const permissions = membershipPermissions(membership)
  return permissions.includes('*') || permissions.includes(permission)
}

export function membershipCanReviewPayments(membership) {
  return membershipHasPermission(membership, 'payments.verify')
}

export function membershipCanAccessAdmin(membership) {
  return ['orders.view', 'payments.view', 'kitchen.view', 'custom_cakes.view'].some(
    (permission) => membershipHasPermission(membership, permission),
  )
}

export const adminApi = {
  async login(email, password) {
    const payload = await rawRequest('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email, password },
    })
    setToken(payload?.data?.accessToken)
    return payload.data
  },

  async me() {
    const payload = await request('/auth/me')
    return payload?.data?.user ?? null
  },

  async listOrders({
    status,
    paymentStatus,
    q,
    from,
    to,
    page = 1,
    limit = 20,
  } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (status) params.set('status', status)
    if (paymentStatus) params.set('paymentStatus', paymentStatus)
    if (q) params.set('q', q)
    if (from) params.set('from', from)
    if (to) params.set('to', to)

    const payload = await request(`/admin/orders?${params}`)
    return {
      orders: payload?.data?.orders ?? [],
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async getOrder(code) {
    const payload = await request(`/admin/orders/${encodeURIComponent(code)}`)
    return payload?.data?.order ?? null
  },

  async updateOrderStatus(code, status, note) {
    const payload = await request(`/admin/orders/${encodeURIComponent(code)}/status`, {
      method: 'PATCH',
      body: note ? { status, note } : { status },
    })
    return payload?.data?.order ?? null
  },

  async listPayments({ status = 'AWAITING_VERIFICATION', page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams({
      status,
      page: String(page),
      limit: String(limit),
    })
    const payload = await request(`/admin/payments?${params}`)
    return {
      payments: payload?.data?.payments ?? [],
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async approvePayment(id, note) {
    const payload = await request(`/admin/payments/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: note ? { note } : {},
    })
    return payload.data
  },

  async rejectPayment(id, note) {
    const payload = await request(`/admin/payments/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: { note },
    })
    return payload.data
  },

  async listCustomRequests({ status, q, from, to, page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (status) params.set('status', status)
    if (q) params.set('q', q)
    if (from) params.set('from', from)
    if (to) params.set('to', to)

    const payload = await request(`/admin/custom-requests?${params}`)
    return {
      requests: payload?.data?.requests ?? [],
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async getCustomRequest(code) {
    const payload = await request(`/admin/custom-requests/${encodeURIComponent(code)}`)
    return payload?.data?.request ?? null
  },

  async updateCustomRequestStatus(code, status, note) {
    const payload = await request(`/admin/custom-requests/${encodeURIComponent(code)}/status`, {
      method: 'PATCH',
      body: note ? { status, note } : { status },
    })
    return payload?.data?.request ?? null
  },

  async createCustomQuotation(code, quotation) {
    const payload = await request(`/admin/custom-requests/${encodeURIComponent(code)}/quotations`, {
      method: 'POST',
      body: quotation,
    })
    return payload?.data?.request ?? null
  },

  async sendCustomQuotation(code, quotationId) {
    const payload = await request(
      `/admin/custom-requests/${encodeURIComponent(code)}/quotations/${encodeURIComponent(quotationId)}/send`,
      { method: 'POST' },
    )
    return payload?.data?.request ?? null
  },

  async convertCustomRequest(code, paymentChoice = 'ADVANCE') {
    const payload = await request(`/admin/custom-requests/${encodeURIComponent(code)}/convert`, {
      method: 'POST',
      body: { paymentChoice },
    })
    return payload.data
  },

  async logout() {
    try {
      await rawRequest('/auth/logout', { method: 'POST', auth: false })
    } finally {
      setToken('')
    }
  },
}

export { UNAUTHORIZED_EVENT }
