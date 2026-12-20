import { ApiError } from '../../storefront/lib/api'

const runtimeApiUrl =
  typeof window !== 'undefined' ? window.__CAKE_ATELIER_API_URL__ || '' : ''
const API_BASE = (import.meta.env.VITE_API_URL || runtimeApiUrl || '/api/v1').replace(/\/$/, '')
const TOKEN_KEY = 'atelier.platformAccessToken'
export const PLATFORM_UNAUTHORIZED_EVENT = 'atelier:platform-unauthorized'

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
  window.dispatchEvent(new CustomEvent(PLATFORM_UNAUTHORIZED_EVENT))
}

async function rawRequest(path, { method = 'GET', body, auth = true } = {}) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new ApiError('We could not reach the platform API. Check your connection and try again.')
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

function query(params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ''
}

export function platformCanManage(user) {
  return user?.platformRole === 'OWNER' || user?.platformRole === 'ADMIN'
}

export const platformApi = {
  async login(email, password, rememberMe = true) {
    const payload = await rawRequest('/auth/login', {
      method: 'POST',
      auth: false,
      body: { email, password, rememberMe: Boolean(rememberMe) },
    })
    const user = payload?.data?.user ?? null

    if (!user?.isPlatformAdmin) {
      await this.logout()
      throw new Error('This account does not have platform administrator access.')
    }

    setToken(payload?.data?.accessToken)
    return user
  },

  async me() {
    const payload = await request('/auth/me')
    const user = payload?.data?.user ?? null
    if (!user?.isPlatformAdmin) {
      setToken('')
      return null
    }
    return user
  },

  async logout() {
    try {
      await rawRequest('/auth/logout', { method: 'POST', auth: false })
    } catch {
      // The local session is cleared even if the API is unreachable.
    } finally {
      setToken('')
    }
  },

  async listPlans() {
    const payload = await request('/platform/plans')
    return {
      plans: payload?.data?.plans ?? [],
      catalog: payload?.data?.catalog ?? { features: [], limits: [] },
    }
  },

  async plans() {
    const { plans } = await this.listPlans()
    return plans.filter((plan) => plan.isActive)
  },

  async createPlan(body) {
    const payload = await request('/platform/plans', { method: 'POST', body })
    return payload?.data?.plan ?? null
  },

  async updatePlan(planId, body) {
    const payload = await request(`/platform/plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      body,
    })
    return payload?.data?.plan ?? null
  },

  async getShopEntitlements(shopId) {
    const payload = await request(
      `/platform/shops/${encodeURIComponent(shopId)}/entitlements`,
    )
    return payload?.data?.entitlements ?? null
  },

  async assignShopPlan(shopId, body) {
    const payload = await request(`/platform/shops/${encodeURIComponent(shopId)}/plan`, {
      method: 'PATCH',
      body,
    })
    return {
      shop: payload?.data?.shop ?? null,
      entitlements: payload?.data?.entitlements ?? null,
      subscription: payload?.data?.subscription ?? null,
    }
  },

  async summary() {
    const payload = await request('/platform/summary')
    return payload?.data?.summary ?? null
  },

  async getOverview() {
    const payload = await request('/platform/overview')
    return payload?.data?.overview ?? null
  },

  async getRevenue(params = {}) {
    const payload = await request(
      `/platform/billing/summary${query({ from: params.from, to: params.to })}`,
    )
    return payload?.data?.revenue ?? null
  },

  async listInvoices(params = {}) {
    const payload = await request(
      `/platform/billing/invoices${query({
        shopId: params.shopId,
        status: params.status,
        q: params.q,
        from: params.from,
        to: params.to,
        page: params.page,
        limit: params.limit,
      })}`,
    )
    return { invoices: payload?.data?.invoices ?? [], meta: payload?.meta ?? null }
  },

  async createInvoice(body) {
    const payload = await request('/platform/billing/invoices', { method: 'POST', body })
    return payload?.data?.invoice ?? null
  },

  async recordInvoicePayment(invoiceId, body) {
    const payload = await request(
      `/platform/billing/invoices/${encodeURIComponent(invoiceId)}/payments`,
      { method: 'POST', body },
    )
    return payload?.data ?? null
  },

  async verifyInvoicePayment(invoiceId, paymentId, body) {
    const payload = await request(
      `/platform/billing/invoices/${encodeURIComponent(invoiceId)}/payments/${encodeURIComponent(paymentId)}/verify`,
      { method: 'POST', body },
    )
    return payload?.data ?? null
  },

  async voidInvoice(invoiceId) {
    const payload = await request(
      `/platform/billing/invoices/${encodeURIComponent(invoiceId)}/void`,
      { method: 'POST' },
    )
    return payload?.data?.invoice ?? null
  },

  async listInvoicePayments(params = {}) {
    const payload = await request(
      `/platform/billing/payments${query({
        shopId: params.shopId,
        status: params.status,
        page: params.page,
        limit: params.limit,
      })}`,
    )
    return { payments: payload?.data?.payments ?? [], meta: payload?.meta ?? null }
  },

  async listCommissions(params = {}) {
    const payload = await request(
      `/platform/billing/commissions${query({
        shopId: params.shopId,
        status: params.status,
        type: params.type,
        q: params.q,
        from: params.from,
        to: params.to,
        page: params.page,
        limit: params.limit,
      })}`,
    )
    return {
      entries: payload?.data?.entries ?? [],
      summary: payload?.data?.summary ?? null,
      meta: payload?.meta ?? null,
    }
  },

  async reverseCommission(entryId, body = {}) {
    const payload = await request(
      `/platform/billing/commissions/${encodeURIComponent(entryId)}/reverse`,
      { method: 'POST', body },
    )
    return payload?.data?.entry ?? null
  },

  async listSettlements(params = {}) {
    const payload = await request(
      `/platform/billing/settlements${query({ shopId: params.shopId, page: params.page, limit: params.limit })}`,
    )
    return { settlements: payload?.data?.settlements ?? [], meta: payload?.meta ?? null }
  },

  async createSettlement(body) {
    const payload = await request('/platform/billing/settlements', { method: 'POST', body })
    return payload?.data?.settlement ?? null
  },

  async getShopBilling(shopId) {
    const payload = await request(
      `/platform/billing/shops/${encodeURIComponent(shopId)}`,
    )
    return payload?.data?.billing ?? null
  },

  async updateShopCommission(shopId, commissionBps) {
    const payload = await request(
      `/platform/shops/${encodeURIComponent(shopId)}/commission`,
      { method: 'PATCH', body: { commissionBps } },
    )
    return payload?.data?.shop ?? null
  },

  async listShops(params = {}) {
    const payload = await request(
      `/platform/shops${query({
        q: params.q,
        status: params.status,
        domain: params.domain,
        page: params.page,
        limit: params.limit,
      })}`,
    )
    return { shops: payload?.data?.shops ?? [], meta: payload?.meta ?? null }
  },

  async getShop(shopId) {
    const payload = await request(`/platform/shops/${encodeURIComponent(shopId)}`)
    return payload?.data?.shop ?? null
  },

  async createShop(body) {
    const payload = await request('/platform/shops', { method: 'POST', body })
    return payload?.data?.shop ?? null
  },

  async updateShop(shopId, body) {
    const payload = await request(`/platform/shops/${encodeURIComponent(shopId)}`, {
      method: 'PATCH',
      body,
    })
    return payload?.data?.shop ?? null
  },

  async getDomain(shopId) {
    const payload = await request(`/platform/shops/${encodeURIComponent(shopId)}/domain`)
    return payload?.data?.domain ?? null
  },

  async verifyDomain(shopId) {
    const payload = await request(
      `/platform/shops/${encodeURIComponent(shopId)}/domain/verify`,
      { method: 'POST' },
    )
    return { shop: payload?.data?.shop ?? null, domain: payload?.data?.domain ?? null }
  },

  async listTeam() {
    const payload = await request('/platform/team')
    return payload?.data?.team ?? []
  },

  async createTeamMember(body) {
    const payload = await request('/platform/team', { method: 'POST', body })
    return payload?.data?.member ?? null
  },

  async updateTeamMember(userId, body) {
    const payload = await request(`/platform/team/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body,
    })
    return payload?.data?.member ?? null
  },

  async listBackups(params = {}) {
    const payload = await request(
      `/platform/backups${query({ page: params.page, limit: params.limit })}`,
    )
    return {
      backups: payload?.data?.backups ?? [],
      schedule: payload?.data?.schedule ?? null,
      archive: payload?.data?.archive ?? null,
      meta: payload?.meta ?? null,
    }
  },

  async createBackup() {
    const payload = await request('/platform/backups', { method: 'POST' })
    return payload?.data?.backup ?? null
  },

  async backupLogs(backupId) {
    const payload = await request(`/platform/backups/${encodeURIComponent(backupId)}/logs`)
    return { backup: payload?.data?.backup ?? null, logs: payload?.data?.logs ?? [] }
  },

  async validateBackup(backupId) {
    const payload = await request(
      `/platform/backups/${encodeURIComponent(backupId)}/validate`,
      { method: 'POST' },
    )
    return payload?.data?.backup ?? null
  },

  async checkBackupRestore(backupId) {
    const payload = await request(
      `/platform/backups/${encodeURIComponent(backupId)}/restore-check`,
      { method: 'POST' },
    )
    return payload?.data?.backup ?? null
  },

  async deleteBackup(backupId) {
    const payload = await request(`/platform/backups/${encodeURIComponent(backupId)}`, {
      method: 'DELETE',
    })
    return payload?.data?.backup ?? null
  },

  async downloadBackup(backupId, allowRefresh = true) {
    let response
    try {
      response = await fetch(
        `${API_BASE}/platform/backups/${encodeURIComponent(backupId)}/download`,
        {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        },
      )
    } catch {
      throw new ApiError('We could not reach the platform API. Check your connection and try again.')
    }

    if (response.status === 401 && allowRefresh) {
      try {
        await refreshSession()
      } catch {
        notifyUnauthorized()
        throw new ApiError('Your session has expired. Please sign in again.', { status: 401 })
      }
      return this.downloadBackup(backupId, false)
    }

    if (!response.ok) {
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      throw new ApiError(payload?.error?.message || 'The archive could not be downloaded.', {
        code: payload?.error?.code,
        status: response.status,
      })
    }

    const blob = await response.blob()
    const disposition = response.headers.get('content-disposition') ?? ''
    const match = /filename="?([^";]+)"?/i.exec(disposition)
    return { blob, filename: match?.[1] ?? 'atelier-backup.dump' }
  },

  async listActivity(params = {}) {
    const payload = await request(
      `/platform/activity${query({
        q: params.q,
        action: params.action,
        shopId: params.shopId,
        page: params.page,
        limit: params.limit,
      })}`,
    )
    return { activity: payload?.data?.activity ?? [], meta: payload?.meta ?? null }
  },

  async updateShopEntitlements(shopId, payload) {
    const body = await request(`/platform/shops/${encodeURIComponent(shopId)}/entitlements`, {
      method: 'PATCH',
      body: payload,
    })
    return body?.data?.entitlements ?? null
  },
}
