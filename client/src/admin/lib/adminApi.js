import { getShopSlug } from '../../lib/tenant'
import { notifyCatalogueChanged } from '../../lib/catalogSync'
import { ApiError } from '../../storefront/lib/api'

const runtimeApiUrl =
  typeof window !== 'undefined' ? window.__CAKE_ATELIER_API_URL__ || '' : ''
const API_BASE = (import.meta.env.VITE_API_URL || runtimeApiUrl || '/api/v1').replace(/\/$/, '')
export { getShopSlug }
const TOKEN_KEY = 'atelier.adminAccessToken'

function apiOrigin() {
  if (API_BASE.startsWith('http')) return new URL(API_BASE).origin
  return window.location.origin
}

export function getAdminAccessToken() {
  return accessToken
}

export function getAdminSocketUrl() {
  return apiOrigin()
}
const UNAUTHORIZED_EVENT = 'atelier:admin-unauthorized'

let accessToken = ''
try {
  accessToken = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ''
} catch {
  accessToken = ''
}

let refreshPromise = null

function setToken(token) {
  accessToken = token || ''
  try {
    if (accessToken) localStorage.setItem(TOKEN_KEY, accessToken)
    else localStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(TOKEN_KEY)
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
        'X-Shop-Slug': getShopSlug(),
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

export async function refreshAdminSession() {
  return refreshSession()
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
    'pickup.view',
    'pickup.manage',
    'delivery.view',
    'delivery.manage',
    'inventory.view',
    'recipes.view',
    'expenses.view',
    'coupons.view',
    'coupons.manage',
    'birthdays.view',
    'birthdays.manage',
    'reports.view',
    'staff.view',
  ],
  ORDER_MANAGER: [
    'orders.view',
    'orders.update_status',
    'payments.view',
    'payments.verify',
    'customers.view',
    'pickup.view',
    'delivery.view',
  ],
  BAKER: ['orders.view', 'kitchen.view', 'kitchen.update', 'pickup.view', 'inventory.view'],
  INVENTORY_MANAGER: [
    'inventory.view',
    'inventory.manage',
    'recipes.view',
    'recipes.manage',
    'kitchen.view',
  ],
  MARKETING: [
    'customers.view',
    'coupons.view',
    'coupons.manage',
    'birthdays.view',
    'birthdays.manage',
    'reports.view',
  ],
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
  return [
    'orders.view',
    'payments.view',
    'kitchen.view',
    'custom_cakes.view',
    'pickup.view',
    'delivery.view',
    'inventory.view',
    'recipes.view',
    'expenses.view',
    'customers.view',
    'coupons.view',
    'birthdays.view',
    'staff.view',
  ].some((permission) => membershipHasPermission(membership, permission))
}

async function downloadFile(path, fallbackName, allowRefresh = true) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: {
        'X-Shop-Slug': getShopSlug(),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    })
  } catch {
    throw new ApiError('We could not reach the bakery API. Check your connection and try again.')
  }

  if (response.status === 401 && allowRefresh) {
    try {
      await refreshSession()
    } catch {
      notifyUnauthorized()
      throw new ApiError('Your session has expired. Please sign in again.', { status: 401 })
    }
    return downloadFile(path, fallbackName, false)
  }

  if (!response.ok) {
    let payload = null
    try {
      payload = await response.json()
    } catch {
      payload = null
    }
    throw new ApiError(payload?.error?.message || 'The download could not be prepared.', {
      code: payload?.error?.code,
      status: response.status,
    })
  }

  const blob = await response.blob()
  const disposition = response.headers.get('content-disposition') ?? ''
  const match = /filename="?([^";]+)"?/i.exec(disposition)
  return { blob, filename: match?.[1] ?? fallbackName }
}

function queryString(params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const adminApi = {
  async login(email, password, rememberMe = false) {
    const payload = await rawRequest('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email, password, rememberMe: Boolean(rememberMe) },
    })
    setToken(payload?.data?.accessToken)
    return payload.data
  },

  async forgotPassword(email) {
    const payload = await rawRequest('/auth/forgot-password', {
      method: 'POST',
      auth: false,
      body: { email },
    })
    return payload?.data ?? null
  },

  async resetPassword(token, password) {
    const payload = await rawRequest('/auth/reset-password', {
      method: 'POST',
      auth: false,
      body: { token, password },
    })
    return payload?.data ?? null
  },

  async listSessions() {
    const payload = await request('/auth/sessions')
    return {
      sessions: payload?.data?.sessions ?? [],
      policy: payload?.data?.policy ?? null,
    }
  },

  async revokeSession(id) {
    const payload = await request(`/auth/sessions/${encodeURIComponent(id)}/revoke`, {
      method: 'POST',
    })
    return payload?.data ?? null
  },

  async revokeOtherSessions() {
    const payload = await request('/auth/sessions/revoke-others', { method: 'POST' })
    return payload?.data ?? null
  },

  async listStaff() {
    const payload = await request('/admin/staff')
    return {
      members: payload?.data?.members ?? [],
      catalog: payload?.data?.catalog ?? null,
      actor: payload?.data?.actor ?? null,
    }
  },

  async createStaff(member) {
    const payload = await request('/admin/staff', { method: 'POST', body: member })
    return payload?.data?.member ?? null
  },

  async updateStaff(membershipId, updates) {
    const payload = await request(`/admin/staff/${encodeURIComponent(membershipId)}`, {
      method: 'PATCH',
      body: updates,
    })
    return payload?.data?.member ?? null
  },

  async sendStaffPasswordReset(membershipId) {
    const payload = await request(
      `/admin/staff/${encodeURIComponent(membershipId)}/password-reset`,
      { method: 'POST' },
    )
    return payload?.data ?? null
  },

  async revokeStaffSessions(membershipId) {
    const payload = await request(
      `/admin/staff/${encodeURIComponent(membershipId)}/sessions/revoke`,
      { method: 'POST' },
    )
    return payload?.data ?? null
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
    history = false,
    page = 1,
    limit = 20,
  } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (status) params.set('status', status)
    if (paymentStatus) params.set('paymentStatus', paymentStatus)
    if (q) params.set('q', q)
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (history) params.set('history', 'true')

    const payload = await request(`/admin/orders?${params}`)
    return {
      orders: payload?.data?.orders ?? [],
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async createOrder(order) {
    const payload = await request('/admin/orders', { method: 'POST', body: order })
    return payload?.data?.order ?? null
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

  async getOrderCalendar({ from, to } = {}) {
    const params = new URLSearchParams({ from, to })
    const payload = await request(`/admin/orders/calendar?${params}`)
    return payload?.data ?? { orders: [], range: { from, to } }
  },

  async listReadyOrders() {
    const payload = await request('/admin/ready')
    return payload?.data?.orders ?? []
  },

  async requestReadyBalance(code) {
    const payload = await request(`/admin/ready/${encodeURIComponent(code)}/balance`, {
      method: 'POST',
    })
    return payload?.data ?? null
  },

  async collectReadyBalance(code, method = 'CASH', note) {
    const payload = await request(`/admin/ready/${encodeURIComponent(code)}/collect`, {
      method: 'POST',
      body: { method, ...(note ? { note } : {}) },
    })
    return payload?.data ?? null
  },

  async adjustReadyBalance(code, balancePaise, note) {
    const payload = await request(`/admin/ready/${encodeURIComponent(code)}/adjust-balance`, {
      method: 'POST',
      body: { balancePaise, ...(note ? { note } : {}) },
    })
    return payload?.data ?? null
  },

  async listRescheduleRequests(status = 'PENDING') {
    const payload = await request(`/admin/reschedules?status=${encodeURIComponent(status)}`)
    return payload?.data?.requests ?? []
  },

  async rescheduleOrder(code, changes) {
    const payload = await request(`/admin/reschedules/orders/${encodeURIComponent(code)}`, {
      method: 'POST',
      body: changes,
    })
    return payload?.data?.order ?? null
  },

  async approveRescheduleRequest(id, adminNote) {
    const payload = await request(`/admin/reschedules/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: adminNote ? { adminNote } : {},
    })
    return payload?.data?.request ?? null
  },

  async rejectRescheduleRequest(id, adminNote) {
    const payload = await request(`/admin/reschedules/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: adminNote ? { adminNote } : {},
    })
    return payload?.data?.request ?? null
  },

  async completeReadyOrder(code, note) {
    const payload = await request(`/admin/ready/${encodeURIComponent(code)}/complete`, {
      method: 'POST',
      body: note ? { note } : {},
    })
    return payload?.data?.order ?? null
  },

  async getReport({ from, to } = {}) {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    const payload = await request(`/admin/reports${params.toString() ? `?${params}` : ''}`)
    return payload?.data ?? null
  },

  async downloadReportCsv(type, { from, to } = {}) {
    const params = new URLSearchParams({ type })
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    return downloadFile(`/admin/reports/export?${params}`, 'report.csv')
  },

  async getBackupSummary() {
    const payload = await request('/admin/backup/summary')
    return payload?.data ?? null
  },

  async downloadBackupExport() {
    return downloadFile('/admin/backup/export', 'bakery-export.json')
  },

  async listPayments({ status = 'AWAITING_VERIFICATION', history = false, page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams({
      status,
      page: String(page),
      limit: String(limit),
      ...(history ? { history: 'true' } : {}),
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

  async getKitchenBoard() {
    const payload = await request('/admin/kitchen')
    return payload?.data ?? null
  },

  async updateKitchenOrder(code, updates) {
    const payload = await request(`/admin/kitchen/orders/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: updates,
    })
    return payload?.data?.order ?? null
  },

  async listDeliveryZones() {
    const payload = await request('/admin/delivery-zones')
    return payload?.data?.zones ?? []
  },

  async createDeliveryZone(zone) {
    const payload = await request('/admin/delivery-zones', { method: 'POST', body: zone })
    notifyCatalogueChanged('delivery-zone')
    return payload?.data?.zone ?? null
  },

  async updateDeliveryZone(id, updates) {
    const payload = await request(`/admin/delivery-zones/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    notifyCatalogueChanged('delivery-zone')
    return payload?.data?.zone ?? null
  },

  async listPickupWindows() {
    const payload = await request('/admin/pickup/windows')
    return payload?.data ?? { windows: [], summary: null }
  },

  async getPickupAvailability(days = 21) {
    const payload = await request(`/storefront/pickup-days?days=${encodeURIComponent(days)}`)
    return payload?.data?.days ?? []
  },

  async getDeliveryAvailability(pincode, days = 21) {
    const params = new URLSearchParams({ pincode: String(pincode || ''), days: String(days) })
    const payload = await request(`/storefront/delivery-options?${params}`)
    return payload?.data?.delivery ?? null
  },

  async createPickupWindow(window) {
    const payload = await request('/admin/pickup/windows', { method: 'POST', body: window })
    notifyCatalogueChanged('pickup-window')
    return payload?.data?.window ?? null
  },

  async updatePickupWindow(id, updates) {
    const payload = await request(`/admin/pickup/windows/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    notifyCatalogueChanged('pickup-window')
    return payload?.data?.window ?? null
  },

  async deletePickupWindow(id) {
    await request(`/admin/pickup/windows/${encodeURIComponent(id)}`, { method: 'DELETE' })
    notifyCatalogueChanged('pickup-window')
  },

  async getPickupDate(date) {
    const payload = await request(`/admin/pickup/dates/${encodeURIComponent(date)}`)
    return payload?.data ?? null
  },

  async savePickupDate(date, slots) {
    const payload = await request(`/admin/pickup/dates/${encodeURIComponent(date)}`, {
      method: 'PUT',
      body: { slots },
    })
    notifyCatalogueChanged('pickup-date')
    return payload?.data ?? null
  },

  async getPickupPolicy() {
    const payload = await request('/admin/pickup/policy')
    return payload?.data ?? null
  },

  async updatePickupPolicy(policy) {
    const payload = await request('/admin/pickup/policy', { method: 'PATCH', body: policy })
    notifyCatalogueChanged('pickup-policy')
    return payload?.data ?? null
  },

  async listPickupBlockedDates({ from } = {}) {
    const query = from ? `?from=${encodeURIComponent(from)}` : ''
    const payload = await request(`/admin/pickup/blocked-dates${query}`)
    return payload?.data?.dates ?? []
  },

  async addPickupBlockedDate({ date, label }) {
    const payload = await request('/admin/pickup/blocked-dates', {
      method: 'POST',
      body: { date, ...(label ? { label } : {}) },
    })
    notifyCatalogueChanged('pickup-blocked')
    return payload?.data?.date ?? null
  },

  async removePickupBlockedDate(id) {
    await request(`/admin/pickup/blocked-dates/${encodeURIComponent(id)}`, { method: 'DELETE' })
    notifyCatalogueChanged('pickup-blocked')
  },

  async getPickupCalendar({ view = 'week', date } = {}) {
    const params = new URLSearchParams({ view })
    if (date) params.set('date', date)
    const payload = await request(`/admin/pickup/calendar?${params}`)
    return payload?.data ?? null
  },

  async getLoyalty() {
    const payload = await request('/admin/loyalty')
    return payload?.data ?? null
  },

  async updateLoyaltySettings(settings) {
    const payload = await request('/admin/loyalty/settings', {
      method: 'PATCH',
      body: settings,
    })
    notifyCatalogueChanged('loyalty')
    return payload?.data ?? null
  },

  async getShop() {
    const payload = await request('/admin/shop')
    return {
      shop: payload?.data?.shop ?? null,
      membership: payload?.data?.membership ?? null,
      entitlements: payload?.data?.entitlements ?? null,
      catalog: payload?.data?.catalog ?? null,
    }
  },

  async listContactMessages({ status, q } = {}) {
    const params = new URLSearchParams()
    if (status) params.set('status', status)
    if (q) params.set('q', q)
    const payload = await request(`/admin/messages${params.size ? `?${params}` : ''}`)
    return payload?.data ?? { messages: [], counts: {} }
  },

  async updateContactMessage(id, updates) {
    const payload = await request(`/admin/messages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    return payload?.data?.message ?? null
  },

  async updateShop(updates) {
    const payload = await request('/admin/shop', { method: 'PATCH', body: updates })
    notifyCatalogueChanged('shop')
    return payload?.data?.shop ?? null
  },

  async updateStorefrontContent(content) {
    const payload = await request('/admin/shop/storefront', {
      method: 'PATCH',
      body: content,
    })
    notifyCatalogueChanged('storefront')
    return payload?.data ?? null
  },

  async uploadShopImage(kind, dataUrl) {
    const payload = await request('/admin/shop/images', {
      method: 'POST',
      body: { kind, dataUrl },
    })
    notifyCatalogueChanged('shop-image')
    return kind === 'gallery' ? payload?.data?.url ?? null : payload?.data?.shop ?? null
  },

  async listShopHolidays() {
    const payload = await request('/admin/shop/holidays')
    return payload?.data?.holidays ?? []
  },

  async addShopHoliday({ date, label }) {
    const payload = await request('/admin/shop/holidays', {
      method: 'POST',
      body: { date, ...(label ? { label } : {}) },
    })
    notifyCatalogueChanged('shop-holiday')
    return payload?.data?.holiday ?? null
  },

  async removeShopHoliday(id) {
    await request(`/admin/shop/holidays/${encodeURIComponent(id)}`, { method: 'DELETE' })
    notifyCatalogueChanged('shop-holiday')
  },

  async getInventory({ q, category, includeInactive } = {}) {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (category) params.set('category', category)
    if (includeInactive) params.set('includeInactive', 'true')
    const query = params.toString()
    const payload = await request(`/admin/inventory${query ? `?${query}` : ''}`)
    return payload?.data ?? null
  },

  async createIngredient(ingredient) {
    const payload = await request('/admin/inventory/ingredients', {
      method: 'POST',
      body: ingredient,
    })
    return payload?.data?.ingredient ?? null
  },

  async updateIngredient(id, updates) {
    const payload = await request(`/admin/inventory/ingredients/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    return payload?.data?.ingredient ?? null
  },

  async recordStockMovement(id, movement) {
    const payload = await request(
      `/admin/inventory/ingredients/${encodeURIComponent(id)}/movements`,
      { method: 'POST', body: movement },
    )
    return payload?.data ?? null
  },

  async listStockMovements({ page = 1, limit = 25, ingredientId, type, from, to } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (ingredientId) params.set('ingredientId', ingredientId)
    if (type) params.set('type', type)
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    const payload = await request(`/admin/inventory/movements?${params}`)
    return {
      movements: payload?.data?.movements ?? [],
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async listSuppliers() {
    const payload = await request('/admin/inventory/suppliers')
    return payload?.data?.suppliers ?? []
  },

  async createSupplier(supplier) {
    const payload = await request('/admin/inventory/suppliers', {
      method: 'POST',
      body: supplier,
    })
    return payload?.data?.supplier ?? null
  },

  async updateSupplier(id, updates) {
    const payload = await request(`/admin/inventory/suppliers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    return payload?.data?.supplier ?? null
  },

  async listRecipes({ page = 1, limit = 25, q } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (q) params.set('q', q)
    const payload = await request(`/admin/recipes?${params}`)
    return {
      rows: payload?.data?.rows ?? [],
      summary: payload?.data?.summary ?? null,
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async getRecipe(productId) {
    const payload = await request(`/admin/recipes/${encodeURIComponent(productId)}`)
    return payload?.data ?? null
  },

  async saveRecipe(productId, recipe) {
    const payload = await request(`/admin/recipes/${encodeURIComponent(productId)}`, {
      method: 'PUT',
      body: recipe,
    })
    return payload?.data ?? null
  },

  async clearRecipe(productId) {
    const payload = await request(`/admin/recipes/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    })
    return payload?.data ?? null
  },

  async listExpenses({ from, to, categoryId, q, page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (categoryId) params.set('categoryId', categoryId)
    if (q) params.set('q', q)
    const payload = await request(`/admin/expenses?${params}`)
    return {
      expenses: payload?.data?.expenses ?? [],
      categories: payload?.data?.categories ?? [],
      range: payload?.data?.range ?? { from, to },
      totals: payload?.data?.totals ?? { amountPaise: 0, count: 0, byCategory: [] },
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async getProfitability({ from, to } = {}) {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    const query = params.toString()
    const payload = await request(`/admin/expenses/summary${query ? `?${query}` : ''}`)
    return payload?.data ?? null
  },

  async listCustomers({ q, sort, marketing, birthday, push, page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (q) params.set('q', q)
    if (sort) params.set('sort', sort)
    for (const [key, value] of [
      ['marketing', marketing],
      ['birthday', birthday],
      ['push', push],
    ]) {
      if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
    }
    const payload = await request(`/admin/customers?${params}`)
    return {
      customers: payload?.data?.customers ?? [],
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async getCustomer(id) {
    const payload = await request(`/admin/customers/${encodeURIComponent(id)}`)
    return payload?.data ?? null
  },

  async updateCustomerNotes(id, internalNotes) {
    const payload = await request(`/admin/customers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { internalNotes },
    })
    return payload?.data ?? null
  },

  async adjustCustomerLoyalty(id, points, reason) {
    const payload = await request(`/admin/customers/${encodeURIComponent(id)}/loyalty`, {
      method: 'POST',
      body: { points, reason },
    })
    return payload?.data ?? null
  },

  async setCustomerConsent(id, type, granted) {
    const payload = await request(`/admin/customers/${encodeURIComponent(id)}/consents`, {
      method: 'POST',
      body: { type, granted },
    })
    return payload?.data ?? null
  },

  async listDeletionRequests({ status = 'PENDING', page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({ status, page: String(page), limit: String(limit) })
    const payload = await request(`/admin/customers/deletion-requests?${params}`)
    return {
      requests: payload?.data?.requests ?? [],
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async listCoupons({ q, status = 'ALL', page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({ status, page: String(page), limit: String(limit) })
    if (q) params.set('q', q)
    const payload = await request(`/admin/coupons?${params}`)
    return {
      coupons: payload?.data?.coupons ?? [],
      summary: payload?.data?.summary ?? null,
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async getCouponOptions() {
    const payload = await request('/admin/coupons/options')
    return {
      categories: payload?.data?.categories ?? [],
      products: payload?.data?.products ?? [],
    }
  },

  async createCoupon(coupon) {
    const payload = await request('/admin/coupons', { method: 'POST', body: coupon })
    notifyCatalogueChanged('coupon')
    return payload?.data?.coupon ?? null
  },

  async updateCoupon(id, updates) {
    const payload = await request(`/admin/coupons/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    notifyCatalogueChanged('coupon')
    return payload?.data?.coupon ?? null
  },

  async getCouponReport(id, { page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    const payload = await request(`/admin/coupons/${encodeURIComponent(id)}/report?${params}`)
    return {
      coupon: payload?.data?.coupon ?? null,
      redemptions: payload?.data?.redemptions ?? [],
      summary: payload?.data?.summary ?? null,
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async listBirthdays({ window = 7, q, consent = 'ALL', status = 'ALL', page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({
      window: String(window),
      consent,
      status,
      page: String(page),
      limit: String(limit),
    })
    if (q) params.set('q', q)
    const payload = await request(`/admin/birthdays?${params}`)
    return {
      birthdays: payload?.data?.birthdays ?? [],
      offers: payload?.data?.offers ?? [],
      summary: payload?.data?.summary ?? null,
      today: payload?.data?.today ?? null,
      defaults: payload?.data?.defaults ?? null,
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async prepareBirthdayCoupons(payload) {
    const response = await request('/admin/birthdays/prepare', {
      method: 'POST',
      body: payload,
    })
    return response?.data ?? null
  },

  async updateBirthdayGreeting(id, updates) {
    const payload = await request(`/admin/birthdays/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    return payload?.data?.greeting ?? null
  },

  async listBirthdayActivity({ status = 'ALL', page = 1, limit = 25 } = {}) {
    const params = new URLSearchParams({ status, page: String(page), limit: String(limit) })
    const payload = await request(`/admin/birthdays/activity?${params}`)
    return {
      greetings: payload?.data?.greetings ?? [],
      summary: payload?.data?.summary ?? null,
      meta: payload?.meta ?? { page, limit, total: 0, pages: 0 },
    }
  },

  async resolveDeletionRequest(id, action, note) {
    const payload = await request(
      `/admin/customers/deletion-requests/${encodeURIComponent(id)}/resolve`,
      { method: 'POST', body: note ? { action, note } : { action } },
    )
    return payload?.data ?? null
  },

  async createExpense(expense) {
    const payload = await request('/admin/expenses', { method: 'POST', body: expense })
    return payload?.data?.expense ?? null
  },

  async updateExpense(id, updates) {
    const payload = await request(`/admin/expenses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    return payload?.data?.expense ?? null
  },

  async listCatalogueProducts({ q, status = 'ALL', categoryId, flag, page = 1, limit = 24 } = {}) {
    const params = new URLSearchParams({ status, page: String(page), limit: String(limit) })
    if (q) params.set('q', q)
    if (categoryId) params.set('categoryId', categoryId)
    if (flag) params.set('flag', flag)
    const payload = await request(`/admin/catalogue/products?${params}`)
    return {
      products: payload?.data?.products ?? [],
      summary: payload?.summary ?? null,
      meta: payload?.meta ?? { page, limit, total: 0, pages: 1 },
    }
  },

  async listCatalogueProductOptions() {
    const payload = await request('/admin/catalogue/products/options')
    return payload?.data ?? { products: [] }
  },

  async getCatalogueProduct(id) {
    const payload = await request(`/admin/catalogue/products/${encodeURIComponent(id)}`)
    return payload?.data?.product ?? null
  },

  async createCatalogueProduct(product) {
    const payload = await request('/admin/catalogue/products', { method: 'POST', body: product })
    notifyCatalogueChanged('product-created')
    return payload?.data?.product ?? null
  },

  async updateCatalogueProduct(id, updates) {
    const payload = await request(`/admin/catalogue/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    notifyCatalogueChanged('product-updated')
    return payload?.data?.product ?? null
  },

  async updateCatalogueProductStatus(id, status) {
    const payload = await request(
      `/admin/catalogue/products/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: { status } },
    )
    notifyCatalogueChanged('product-status')
    return payload?.data?.product ?? null
  },

  async deleteCatalogueProduct(id) {
    await request(`/admin/catalogue/products/${encodeURIComponent(id)}`, { method: 'DELETE' })
    notifyCatalogueChanged('product-deleted')
  },

  async uploadProductImage(dataUrl) {
    const payload = await request('/admin/catalogue/products/images', {
      method: 'POST',
      body: { dataUrl },
    })
    notifyCatalogueChanged('product-image')
    return payload?.data?.url ?? null
  },

  async listProductCategories() {
    const payload = await request('/admin/catalogue/categories')
    return payload?.data?.categories ?? []
  },

  async createProductCategory(category) {
    const payload = await request('/admin/catalogue/categories', {
      method: 'POST',
      body: category,
    })
    notifyCatalogueChanged('category-created')
    return payload?.data?.category ?? null
  },

  async updateProductCategory(id, updates) {
    const payload = await request(`/admin/catalogue/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: updates,
    })
    notifyCatalogueChanged('category-updated')
    return payload?.data?.category ?? null
  },

  async deleteProductCategory(id) {
    await request(`/admin/catalogue/categories/${encodeURIComponent(id)}`, { method: 'DELETE' })
    notifyCatalogueChanged('category-deleted')
  },

  async listNotifications({ page = 1, limit = 20, unread = false, sync = false } = {}) {
    const body = await request(
      `/admin/notifications${queryString({ page, limit, unread: unread ? 'true' : undefined, sync: sync ? 'true' : undefined })}`,
    )
    return { notifications: body?.data?.notifications ?? [], meta: body?.meta ?? null }
  },

  async notificationSummary() {
    const body = await request('/admin/notifications/summary')
    return body?.data ?? { unread: 0, total: 0 }
  },

  async markNotificationRead(id) {
    await request(`/admin/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' })
  },

  async markAllNotificationsRead() {
    const body = await request('/admin/notifications/read-all', { method: 'POST' })
    return body?.data?.updated ?? 0
  },

  async clearNotification(id) {
    await request(`/admin/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  async clearAllNotifications() {
    const body = await request('/admin/notifications', { method: 'DELETE' })
    return body?.data?.cleared ?? 0
  },

  async getPushConfiguration() {
    const body = await request('/admin/notifications/push')
    return body?.data ?? { configured: false, publicKey: null, devices: 0, customers: 0 }
  },

  async subscribeAdminPush(payload) {
    const body = await request('/admin/notifications/push/subscribe', {
      method: 'POST',
      body: payload,
    })
    return body?.data?.subscription ?? null
  },

  async unsubscribeAdminPush(endpoint) {
    const body = await request('/admin/notifications/push/subscribe', {
      method: 'DELETE',
      body: { endpoint },
    })
    return body?.data ?? null
  },

  async broadcastNotification(payload) {
    const body = await request('/admin/notifications/broadcast', {
      method: 'POST',
      body: payload,
    })
    return body?.data ?? null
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
