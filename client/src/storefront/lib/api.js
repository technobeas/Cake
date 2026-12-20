import { getShopSlug } from '../../lib/tenant'

const runtimeApiUrl =
  typeof window !== 'undefined' ? window.__CAKE_ATELIER_API_URL__ || '' : ''
const API_BASE = (import.meta.env.VITE_API_URL || runtimeApiUrl || '/api/v1').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, { code = 'REQUEST_FAILED', status = 0, details = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: {
        'X-Shop-Slug': getShopSlug(),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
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

  return payload?.data
}

export function assetUrl(url) {
  if (!url) return null
  if (/^https?:\/\//i.test(url)) return url
  const origin = /^https?:\/\//i.test(API_BASE) ? new URL(API_BASE).origin : ''
  return `${origin}${url.startsWith('/') ? '' : '/'}${url}`
}

export const shopApi = {
  getShop: () => request('/storefront/shop').then((data) => data.shop),
  getCategories: () => request('/storefront/categories').then((data) => data.categories),
  getProducts: ({ page = 1, limit = 100, category, q, featured, bestseller } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (category) params.set('category', category)
    if (q) params.set('q', q)
    if (featured) params.set('featured', String(featured))
    if (bestseller) params.set('bestseller', String(bestseller))
    return request(`/storefront/products?${params}`)
  },
  getPickupDays: (days = 10, productIds = []) => {
    const params = new URLSearchParams({ days: String(days) })
    if (productIds.length) params.set('productIds', productIds.join(','))
    return request(`/storefront/pickup-days?${params}`).then((data) => data.days)
  },
  getDeliveryOptions: (pincode, days = 10, productIds = []) => {
    const params = new URLSearchParams({ pincode: String(pincode || ''), days: String(days) })
    if (productIds.length) params.set('productIds', productIds.join(','))
    return request(`/storefront/delivery-options?${params}`).then((data) => data.delivery)
  },
  calculateCheckout: (payload) =>
    request('/checkout/calculate', { method: 'POST', body: payload }),
  createPaymentIntent: (payload) =>
    request('/checkout/payment-intent', { method: 'POST', body: payload }),
  placeOrder: (payload) => request('/checkout/place-order', { method: 'POST', body: payload }),
  lookupOrder: (code, phone) =>
    request('/orders/lookup', { method: 'POST', body: { code, phone } }),
  requestReschedule: (code, payload) =>
    request(`/orders/${encodeURIComponent(code)}/reschedule-requests`, {
      method: 'POST',
      body: payload,
    }),
  cancelRescheduleRequest: (code, requestId, phone) =>
    request(
      `/orders/${encodeURIComponent(code)}/reschedule-requests/${encodeURIComponent(
        requestId,
      )}/cancel`,
      { method: 'POST', body: { phone } },
    ),
  submitPaymentProof: (code, payload) =>
    request(`/orders/${encodeURIComponent(code)}/payment-proof`, {
      method: 'POST',
      body: payload,
    }),
  requestBalancePayment: (code, phone) =>
    request(`/orders/${encodeURIComponent(code)}/balance-payment`, {
      method: 'POST',
      body: { phone },
    }),
  createCustomRequest: (payload) =>
    request('/custom-requests', { method: 'POST', body: payload }).then((data) => data.request),
  sendContactMessage: (payload) => request('/storefront/contact', { method: 'POST', body: payload }),
  lookupCustomRequest: (code, phone) =>
    request('/custom-requests/lookup', { method: 'POST', body: { code, phone } }).then(
      (data) => data.request,
    ),
  approveCustomRequest: (code, phone) =>
    request(`/custom-requests/${encodeURIComponent(code)}/approve`, {
      method: 'POST',
      body: { phone },
    }).then((data) => data.request),
  requestCustomRequestRevision: (code, phone, note) =>
    request(`/custom-requests/${encodeURIComponent(code)}/revision`, {
      method: 'POST',
      body: { phone, note },
    }).then((data) => data.request),
  rejectCustomRequest: (code, phone, note) =>
    request(`/custom-requests/${encodeURIComponent(code)}/reject`, {
      method: 'POST',
      body: { phone, ...(note ? { note } : {}) },
    }).then((data) => data.request),
}

export { API_BASE }
