#!/usr/bin/env node
/**
 * Full-stack smoke test for the Cake Atelier SaaS.
 *
 * Usage (from the server folder):
 *   npm run smoke
 *   npm run smoke -- --tenants=10
 *   npm run smoke -- --no-browser
 *
 * The API and web server must already be running. The script creates its own
 * temporary QA bakeries, exercises them concurrently, and deletes them in a
 * finally block so the real tenants are left untouched.
 */
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { prisma } from '../src/db/prisma.js'

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value = 'true'] = arg.replace(/^--/, '').split('=')
    return [key, value]
  }),
)

const API = String(args.get('api') || process.env.SMOKE_API_URL || 'http://127.0.0.1:4100/api/v1').replace(/\/$/, '')
const WEB = String(args.get('web') || process.env.SMOKE_WEB_URL || 'http://127.0.0.1:3100').replace(/\/$/, '')
const TENANT_COUNT = Math.max(2, Number(args.get('tenants') || process.env.SMOKE_TENANTS || 10))
const SHOP_SLUG = String(process.env.SMOKE_SHOP_SLUG || 'the-cake-atelier')
const OWNER_EMAIL = String(process.env.SMOKE_OWNER_EMAIL || 'owner@thecakeatelier.test')
const OWNER_PASSWORD = String(process.env.SMOKE_OWNER_PASSWORD || 'Atelier@12345')
const PLATFORM_EMAIL = String(process.env.SMOKE_PLATFORM_EMAIL || 'admin@cakeatelier.test')
const PLATFORM_PASSWORD = String(process.env.SMOKE_PLATFORM_PASSWORD || 'Platform@12345')
const QA_PASSWORD = 'SmokeTenant@12345'
const SKIP_BROWSER = args.has('no-browser') || process.env.SMOKE_SKIP_BROWSER === '1'
const HEADED = args.has('headed')
const stamp = Date.now().toString(36).slice(-6)
const prefix = `smoke-${stamp}`
const today = new Date().toISOString().slice(0, 10)
const failures = []
const warnings = []
const createdShops = []
let checksRun = 0
let browser
let cleanupStarted = false

function recordFailure(area, message, detail = null) {
  failures.push({ area, message, detail })
  console.error(`FAIL ${area}: ${message}${detail ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ''}`)
}

function recordWarning(area, message) {
  warnings.push({ area, message })
  console.warn(`WARN ${area}: ${message}`)
}

function assert(area, condition, message, detail = null) {
  checksRun += 1
  if (!condition) recordFailure(area, message, detail)
  return Boolean(condition)
}

async function jsonRequest(path, { method = 'GET', token, shopSlug, body, ip = '203.0.113.10', timeout = 20_000 } = {}) {
  const headers = { 'x-forwarded-for': ip }
  if (token) headers.Authorization = `Bearer ${token}`
  if (shopSlug) headers['x-shop-slug'] = shopSlug
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  try {
    const init = { method, headers, signal: AbortSignal.timeout(timeout) }
    if (method !== 'GET' && body !== undefined) init.body = JSON.stringify(body)
    const response = await fetch(`${API}${path}`, init)
    const text = await response.text()
    let parsed = null
    try {
      parsed = text ? JSON.parse(text) : null
    } catch {
      parsed = { raw: text.slice(0, 500) }
    }
    return { status: response.status, ok: response.ok, body: parsed }
  } catch (error) {
    return { status: 0, ok: false, body: null, error: error.message }
  }
}

async function login(email, password, shopSlug, ip) {
  const result = await jsonRequest('/auth/login', {
    method: 'POST',
    body: { email, password },
    shopSlug,
    ip,
  })
  return { ...result, token: result.body?.data?.accessToken || '' }
}

const ADMIN_PATHS = [
  '/auth/me',
  '/auth/sessions',
  '/admin/shop',
  '/admin/shop/holidays',
  '/admin/orders?limit=5',
  `/admin/orders/calendar?from=${today}&to=${today}`,
  '/admin/ready',
  '/admin/payments?limit=5',
  '/admin/custom-requests?limit=5',
  '/admin/kitchen',
  '/admin/delivery-zones',
  '/admin/pickup/windows',
  '/admin/pickup/policy',
  '/admin/pickup/blocked-dates',
  `/admin/pickup/calendar?view=week&date=${today}`,
  '/admin/catalogue/products?limit=5',
  '/admin/catalogue/categories',
  '/admin/inventory?limit=5',
  '/admin/inventory/movements?limit=5',
  '/admin/inventory/suppliers',
  '/admin/recipes?limit=5',
  '/admin/expenses?limit=5',
  '/admin/expenses/summary',
  '/admin/customers?limit=5',
  '/admin/customers/deletion-requests?limit=5',
  '/admin/coupons?limit=5',
  '/admin/coupons/options',
  '/admin/birthdays?limit=5',
  '/admin/birthdays/activity?limit=5',
  '/admin/notifications?limit=5',
  '/admin/notifications/summary',
  '/admin/notifications/push',
  '/admin/messages?limit=5',
  '/admin/reports?from=2026-11-01&to=2026-11-30',
  '/admin/backup/summary',
  '/admin/staff',
  '/admin/loyalty',
]

const PLATFORM_PATHS = [
  '/platform/overview',
  '/platform/summary',
  '/platform/shops?limit=50',
  '/platform/plans',
  '/platform/activity?limit=50',
  '/platform/billing/summary',
  '/platform/billing/invoices?limit=10',
  '/platform/billing/commissions?limit=10',
  '/platform/billing/settlements?limit=10',
  '/platform/billing/payments?limit=10',
  '/platform/backups?page=1&limit=10',
  '/platform/team',
]

const ADMIN_PAGES = [
  ['/admin', /orders/i],
  ['/admin/orders', /orders/i],
  ['/admin/calendar', /order calendar/i],
  ['/admin/ready', /ready orders/i],
  ['/admin/reports', /reports/i],
  ['/admin/backup', /backup/i],
  ['/admin/kitchen', /kitchen/i],
  ['/admin/payments', /payments/i],
  ['/admin/custom-requests', /custom cakes/i],
  ['/admin/pickup', /pickup/i],
  ['/admin/delivery', /delivery/i],
  ['/admin/catalogue', /catalogue/i],
  ['/admin/storefront', /storefront/i],
  ['/admin/inventory', /inventory/i],
  ['/admin/recipes', /recipes/i],
  ['/admin/expenses', /expenses/i],
  ['/admin/customers', /customers/i],
  ['/admin/loyalty', /loyalty/i],
  ['/admin/coupons', /coupons/i],
  ['/admin/birthdays', /birthdays/i],
  ['/admin/notifications', /notifications/i],
  ['/admin/team', /team/i],
  ['/admin/messages', /messages/i],
  ['/admin/settings', /settings/i],
  ['/admin/sessions', /sessions/i],
]

const STOREFRONT_PAGES = [
  ['', /atelier/i],
  ['/shop', /shop|collection/i],
  ['/product/vanilla-bean-cupcakes', /vanilla bean cupcakes/i],
  ['/checkout', /checkout|bag/i],
  ['/track', /track/i],
  ['/account', /account/i],
  ['/account/notifications', /notification/i],
  ['/custom-cakes', /custom|bespoke/i],
  ['/our-story', /our story|story/i],
  ['/gallery', /gallery/i],
  ['/contact', /contact/i],
  ['/policies', /privacy/i],
  ['/policies/privacy', /privacy/i],
  ['/policies/terms', /terms/i],
  ['/policies/refunds', /refund/i],
]

const PLATFORM_PAGES = [
  ['/platform', /overview/i],
  ['/platform/shops', /bakeries/i],
  ['/platform/activity', /activity/i],
  ['/platform/plans', /plans/i],
  ['/platform/billing', /billing/i],
  ['/platform/backups', /backups/i],
  ['/platform/team', /team/i],
]

const PUBLIC_PAGES = [
  ['/', /atelier|bakery/i],
  ['/admin/login', /studio desk|studio access/i],
  ['/admin/forgot-password', /forgot|reset/i],
  ['/admin/reset-password', /reset|password/i],
  ['/platform/login', /console|platform sign in/i],
]

function findBrowserExecutable() {
  const candidates = [
    process.env.SMOKE_BROWSER_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)
  return candidates.find((candidate) => existsSync(candidate)) || ''
}

async function pageCheck(page, route, expected, area) {
  checksRun += 1
  const consoleErrors = []
  const pageErrors = []
  const serverErrors = []
  const onConsole = (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    // Signed-out customer checks legitimately return 401 on public pages.
    if (/Failed to load resource.*40[13]/i.test(text)) return
    consoleErrors.push(text)
  }
  const onPageError = (error) => pageErrors.push(error.message)
  const onResponse = (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  }
  page.on('console', onConsole)
  page.on('pageerror', onPageError)
  page.on('response', onResponse)
  try {
    await page.goto(`${WEB}${route}`, { waitUntil: 'domcontentloaded', timeout: 20_000 })
    await page.waitForTimeout(900)
    const text = await page.locator('body').innerText().catch(() => '')
    const hasMarker = expected.test(text)
    const hasErrorBoundary = /something went wrong|page not found|storefront unavailable|could not load/i.test(text)
    if (!hasMarker || hasErrorBoundary || pageErrors.length || serverErrors.length) {
      recordFailure(area, `${route} did not render cleanly`, {
        marker: hasMarker,
        errorBoundary: hasErrorBoundary,
        pageErrors,
        serverErrors,
        consoleErrors: consoleErrors.slice(0, 3),
        text: text.slice(0, 180).replace(/\s+/g, ' '),
      })
    }
  } catch (error) {
    recordFailure(area, `${route} navigation failed`, { error: error.message })
  } finally {
    page.off('console', onConsole)
    page.off('pageerror', onPageError)
    page.off('response', onResponse)
  }
}

async function runBrowserChecks(adminToken, platformToken) {
  const executablePath = findBrowserExecutable()
  if (!executablePath) {
    recordFailure('browser', 'No Chrome/Edge executable found. Set SMOKE_BROWSER_PATH or use --no-browser.')
    return
  }

  browser = await chromium.launch({ executablePath, headless: !HEADED })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await context.addInitScript(
    ({ adminToken: admin, platformToken: platform, shopSlug }) => {
      localStorage.setItem('atelier.adminAccessToken', admin)
      localStorage.setItem('atelier.platformAccessToken', platform)
      localStorage.setItem('atelier.shopSlug', shopSlug)
    },
    { adminToken, platformToken, shopSlug: SHOP_SLUG },
  )
  const page = await context.newPage()

  for (const [route, marker] of ADMIN_PAGES) await pageCheck(page, route, marker, 'admin page')
  for (const [suffix, marker] of STOREFRONT_PAGES) await pageCheck(page, `/shop/${SHOP_SLUG}${suffix}`, marker, 'storefront page')
  for (const [route, marker] of PLATFORM_PAGES) await pageCheck(page, route, marker, 'platform page')

  // Recent features: print actions, admin push panel, and per-shop entitlements.
  await page.goto(`${WEB}/admin/orders`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(800)
  const manage = page.getByRole('button', { name: /manage/i }).first()
  if (await manage.count()) {
    await manage.click()
    await page.waitForTimeout(600)
    if (!(await page.getByRole('button', { name: /print details/i }).count())) {
      recordFailure('recent features', 'Order dialog has no Print details action')
    }
  } else {
    recordWarning('recent features', 'No order available to open the order dialog print check')
  }

  await page.goto(`${WEB}/admin/kitchen`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(700)
  if (!(await page.getByRole('button', { name: /print plan/i }).count())) {
    recordFailure('recent features', 'Kitchen page has no Print plan action')
  }

  await page.goto(`${WEB}/admin/notifications`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(700)
  if (!(await page.getByText(/alerts on this device/i).count())) {
    recordFailure('recent features', 'Admin notifications page has no device push panel')
  }

  await page.goto(`${WEB}/platform/shops`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(700)
  const openBakery = page.getByRole('button', { name: /open bakery/i }).first()
  if (await openBakery.count()) {
    await openBakery.click()
    await page.waitForTimeout(700)
    if (!(await page.getByText(/features for this bakery/i).count())) {
      recordFailure('recent features', 'Platform shop dialog has no per-shop feature controls')
    }
  }

  const publicContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const publicPage = await publicContext.newPage()
  for (const [route, marker] of PUBLIC_PAGES) await pageCheck(publicPage, route, marker, 'public/auth page')
  await publicContext.close()
  await context.close()
}

async function cleanup() {
  if (cleanupStarted || createdShops.length === 0) return
  cleanupStarted = true
  try {
    await prisma.shop.deleteMany({ where: { id: { in: createdShops.map((shop) => shop.id) } } })
    await prisma.user.deleteMany({ where: { email: { in: createdShops.map((shop) => shop.ownerEmail) } } })
    console.log(`CLEANUP removed ${createdShops.length} QA bakeries`)
  } catch (error) {
    console.error(`CLEANUP failed: ${error.message}`)
    failures.push({ area: 'cleanup', message: error.message })
  }
}

async function main() {
  console.log(`SMOKE API=${API} WEB=${WEB} tenants=${TENANT_COUNT}`)

  const health = await jsonRequest('/health')
  assert('health', health.ok && health.body?.data?.status === 'ok', 'API health is not ok', health)

  const platformLogin = await login(PLATFORM_EMAIL, PLATFORM_PASSWORD, null, '198.18.0.11')
  assert('platform login', platformLogin.ok && platformLogin.token, 'Platform login failed', platformLogin)
  const platformToken = platformLogin.token

  const ownerLogin = await login(OWNER_EMAIL, OWNER_PASSWORD, SHOP_SLUG, '198.18.0.10')
  assert('main shop login', ownerLogin.ok && ownerLogin.token, 'Main shop owner login failed', ownerLogin)
  const ownerToken = ownerLogin.token

  if (ownerToken) {
    for (const path of ADMIN_PATHS) {
      const result = await jsonRequest(path, { token: ownerToken, shopSlug: SHOP_SLUG, ip: '198.18.0.10' })
      assert('admin api', result.ok, `${path} returned ${result.status}`, result.body)
    }
  }

  if (platformToken) {
    for (const path of PLATFORM_PATHS) {
      const result = await jsonRequest(path, { token: platformToken, ip: '198.18.0.11' })
      assert('platform api', result.ok, `${path} returned ${result.status}`, result.body)
    }
    const activity = await jsonRequest('/platform/activity?limit=50', { token: platformToken, ip: '198.18.0.11' })
    const actions = activity.body?.data?.activity ?? []
    const platformPrefixes = ['shop.', 'platform_user.', 'plan.', 'billing.', 'backup.']
    const leaked = actions.filter((entry) => !platformPrefixes.some((prefix) => entry.action.startsWith(prefix)))
    assert('platform activity', activity.ok && leaked.length === 0, 'Tenant activity leaked into platform activity', leaked)
  }

  const publicShop = await jsonRequest('/storefront/shop', { shopSlug: SHOP_SLUG })
  assert('storefront', publicShop.ok && publicShop.body?.data?.shop?.slug === SHOP_SLUG, 'Public shop lookup failed', publicShop)
  const publicProducts = await jsonRequest('/storefront/products?limit=10', { shopSlug: SHOP_SLUG })
  const productSlug = publicProducts.body?.data?.products?.[0]?.slug
  assert('storefront', publicProducts.ok, 'Public product list failed', publicProducts)
  if (productSlug) {
    const product = await jsonRequest(`/storefront/products/${encodeURIComponent(productSlug)}`, { shopSlug: SHOP_SLUG })
    assert('storefront', product.ok && product.body?.data?.product?.slug === productSlug, 'Public product detail failed', product)
  }
  const pickupDays = await jsonRequest('/storefront/pickup-days?days=14', { shopSlug: SHOP_SLUG })
  assert('storefront', pickupDays.ok, 'Public pickup days failed', pickupDays)
  const deliveryOptions = await jsonRequest('/storefront/delivery-options?pincode=411001', { shopSlug: SHOP_SLUG })
  assert('storefront', deliveryOptions.ok, 'Public delivery options failed', deliveryOptions)

  const qaShops = []
  for (let index = 1; index < TENANT_COUNT; index += 1) {
    const slug = `${prefix}-${String(index).padStart(2, '0')}`
    const ownerEmail = `${prefix}-${index}@example.test`
    const created = await jsonRequest('/platform/shops', {
      method: 'POST',
      token: platformToken,
      ip: '198.18.0.11',
      body: {
        name: `Smoke Bakery ${index}`,
        slug,
        ownerName: `Smoke Owner ${index}`,
        ownerEmail,
        ownerPassword: QA_PASSWORD,
        planCode: 'growth',
        status: 'ACTIVE',
      },
    })
    if (!created.ok || !created.body?.data?.shop?.id) {
      recordFailure('tenant setup', `Could not create ${slug}`, created)
      continue
    }
    const qa = { id: created.body.data.shop.id, slug, name: `Smoke Bakery ${index}`, ownerEmail }
    qaShops.push(qa)
    createdShops.push(qa)
  }

  const tenants = [{ slug: SHOP_SLUG, name: 'The Cake Atelier', ownerEmail: OWNER_EMAIL, password: OWNER_PASSWORD, existing: true }, ...qaShops.map((shop) => ({ ...shop, password: QA_PASSWORD }))]
  assert('tenant setup', tenants.length >= TENANT_COUNT, `Only ${tenants.length} of ${TENANT_COUNT} tenants available`)

  const concurrent = await Promise.all(
    tenants.map(async (tenant, index) => {
      const ip = `198.19.${Math.floor(index / 200)}.${(index % 200) + 20}`
      const session = await login(tenant.ownerEmail, tenant.password, tenant.slug, ip)
      if (!session.token) return { tenant: tenant.slug, login: session.status, ok: false }
      const [me, shop, orders, products, customers, notifications] = await Promise.all([
        jsonRequest('/auth/me', { token: session.token, shopSlug: tenant.slug, ip }),
        jsonRequest('/admin/shop', { token: session.token, shopSlug: tenant.slug, ip }),
        jsonRequest('/admin/orders?limit=5', { token: session.token, shopSlug: tenant.slug, ip }),
        jsonRequest('/admin/catalogue/products?limit=5', { token: session.token, shopSlug: tenant.slug, ip }),
        jsonRequest('/admin/customers?limit=5', { token: session.token, shopSlug: tenant.slug, ip }),
        jsonRequest('/admin/notifications?limit=5', { token: session.token, shopSlug: tenant.slug, ip }),
      ])
      const other = tenants[(index + 1) % tenants.length]
      const cross = await jsonRequest('/admin/shop', { token: session.token, shopSlug: other.slug, ip })
      return {
        tenant: tenant.slug,
        login: session.status,
        token: session.token,
        ip,
        me: me.ok && me.body?.data?.user?.memberships?.length === 1,
        shop: shop.ok && shop.body?.data?.shop?.slug === tenant.slug,
        orders: orders.ok,
        products: products.ok,
        customers: customers.ok,
        notifications: notifications.ok,
        empty: tenant.existing
          ? true
          : [orders, products, customers, notifications].every((result) => {
              const data = result.body?.data
              if (!data || typeof data !== 'object') return false
              const list = Object.values(data).find((value) => Array.isArray(value))
              return Array.isArray(list) && list.length === 0
            }),
        cross: cross.status,
      }
    }),
  )

  for (const result of concurrent) {
    assert('tenancy', result.login === 200 && result.me && result.shop, `${result.tenant} did not resolve to its own tenant`, result)
    assert('tenancy', result.orders && result.products && result.customers && result.notifications, `${result.tenant} admin APIs failed`, result)
    assert('tenancy', result.empty, `${result.tenant} saw another tenant's data`, result)
    assert('tenancy', result.cross === 403, `${result.tenant} cross-tenant request returned ${result.cross}`, result)
    const publicTenant = await jsonRequest('/storefront/shop', { shopSlug: result.tenant })
    assert('tenancy', publicTenant.ok && publicTenant.body?.data?.shop?.slug === result.tenant, `${result.tenant} public storefront failed`, publicTenant)
  }

  const platformShops = await jsonRequest('/platform/shops?limit=50', { token: platformToken, ip: '198.18.0.11' })
  assert('tenancy', (platformShops.body?.data?.shops ?? []).length >= TENANT_COUNT, `Platform only lists ${platformShops.body?.data?.shops?.length ?? 0} shops`, platformShops.body)

  // Write flow inside one QA tenant, including the per-shop entitlement override.
  const firstQa = qaShops[0]
  if (firstQa) {
    const session = concurrent.find((entry) => entry.tenant === firstQa.slug)
    const token = session?.token
    if (token) {
      const category = await jsonRequest('/admin/catalogue/categories', {
        method: 'POST', token, shopSlug: firstQa.slug, ip: session.ip,
        body: { name: `Smoke Category ${stamp}`, slug: `smoke-category-${stamp}`, isActive: true },
      })
      const product = await jsonRequest('/admin/catalogue/products', {
        method: 'POST', token, shopSlug: firstQa.slug, ip: session.ip,
        body: {
          name: `Smoke Cake ${stamp}`,
          slug: `smoke-cake-${stamp}`,
          status: 'ACTIVE',
          basePricePaise: 49900,
          categoryId: category.body?.data?.category?.id ?? null,
          preparationDays: 1,
          tags: ['smoke'],
        },
      })
      assert('write flow', category.ok && product.ok, 'Category/product creation failed', { category, product })
      if (product.body?.data?.product) {
        const current = product.body.data.product
        const updated = await jsonRequest(`/admin/catalogue/products/${current.id}`, {
          method: 'PATCH', token, shopSlug: firstQa.slug, ip: session.ip,
          body: {
            name: current.name, slug: current.slug, description: current.description ?? '',
            categoryId: current.categoryId ?? null, status: current.status,
            basePricePaise: current.basePricePaise, servesMin: current.servesMin ?? null,
            servesMax: current.servesMax ?? null, preparationDays: current.preparationDays ?? 1,
            isFeatured: true, isTrending: false, isBestseller: false, isNewArrival: false,
            isAvailable: true, availableFrom: null, availableUntil: null,
            tags: current.tags ?? [], images: [], options: [],
          },
        })
        assert('write flow', updated.ok, 'Product update failed', updated)
      }
      const coupon = await jsonRequest('/admin/coupons', {
        method: 'POST', token, shopSlug: firstQa.slug, ip: session.ip,
        body: {
          code: `SMOKE${stamp}`.toUpperCase(), label: 'Smoke offer', type: 'PERCENT', value: 10,
          minOrderPaise: 0, isActive: true, eligibleProductIds: [], eligibleCategoryIds: [],
        },
      })
      assert('write flow', coupon.ok, 'Coupon creation failed', coupon)
      const contact = await jsonRequest('/storefront/contact', {
        method: 'POST', shopSlug: firstQa.slug, ip: session.ip,
        body: { name: 'Smoke Customer', phone: '9876500000', email: 'smoke-customer@example.test', message: `Smoke contact ${stamp}` },
      })
      assert('write flow', contact.ok, 'Public contact submission failed', contact)
      const messages = await jsonRequest('/admin/messages?limit=5', { token, shopSlug: firstQa.slug, ip: session.ip })
      assert('write flow', messages.ok && (messages.body?.data?.messages ?? []).some((message) => message.message.includes(stamp)), 'Contact message did not reach the studio inbox', messages)
      const publicProducts = await jsonRequest('/storefront/products?limit=10', { shopSlug: firstQa.slug })
      assert('write flow', (publicProducts.body?.data?.products ?? []).some((item) => item.slug === `smoke-cake-${stamp}`), 'New product is not public', publicProducts)
      const crossWrite = await jsonRequest('/admin/catalogue/products?limit=10', { token, shopSlug: SHOP_SLUG, ip: session.ip })
      assert('write flow', crossWrite.status === 403, 'Cross-tenant product read was not blocked', crossWrite)

      const entitlements = await jsonRequest(`/platform/shops/${firstQa.id}/entitlements`, { token: platformToken, ip: '198.18.0.11' })
      assert('shop entitlements', entitlements.ok, 'Could not read shop entitlements', entitlements)
      const override = await jsonRequest(`/platform/shops/${firstQa.id}/entitlements`, {
        method: 'PATCH', token: platformToken, ip: '198.18.0.11',
        body: { features: { delivery: true }, limits: {}, replace: true },
      })
      assert('shop entitlements', override.ok && override.body?.data?.entitlements?.features?.delivery === true, 'Per-shop feature override failed', override)
      const reset = await jsonRequest(`/platform/shops/${firstQa.id}/entitlements`, {
        method: 'PATCH', token: platformToken, ip: '198.18.0.11',
        body: { features: {}, limits: {}, replace: true },
      })
      assert('shop entitlements', reset.ok && Object.keys(reset.body?.data?.entitlements?.overrides?.features ?? {}).length === 0, 'Per-shop feature reset failed', reset)
    }
  }

  if (!SKIP_BROWSER && ownerToken && platformToken) {
    await runBrowserChecks(ownerToken, platformToken)
  } else if (SKIP_BROWSER) {
    console.log('SKIP browser page checks (--no-browser)')
  }
}

process.on('SIGINT', async () => {
  await cleanup()
  if (browser) await browser.close().catch(() => {})
  await prisma.$disconnect().catch(() => {})
  process.exit(130)
})

try {
  await main()
} catch (error) {
  recordFailure('runner', error.message)
} finally {
  await cleanup()
  if (browser) await browser.close().catch(() => {})
  await prisma.$disconnect().catch(() => {})
}

console.log(`\nSUMMARY ${failures.length === 0 ? 'PASS' : 'FAIL'} — ${checksRun} checks, ${failures.length} failure(s), ${warnings.length} warning(s), ${createdShops.length} temporary tenant(s)`)
if (failures.length) {
  console.log(JSON.stringify(failures, null, 2))
  process.exitCode = 1
}
