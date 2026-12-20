#!/usr/bin/env node
/**
 * Temporary end-to-end order-flow probe. Creates a disposable bakery, exercises
 * checkout, capacity, plan limits and pickup/delivery reschedules, then deletes it.
 */
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { prisma } from '../src/db/prisma.js'

const API = 'http://127.0.0.1:4100/api/v1'
const WEB = 'http://127.0.0.1:3100'
const stamp = Date.now().toString(36).slice(-6)
const slug = `flow-${stamp}`
const ownerEmail = `flow-${stamp}@example.test`
const password = 'FlowTenant@12345'
const customerPhone = '9876501234'
const customer = { name: 'Flow Customer', phone: customerPhone, email: 'flow@example.test' }
let shopId = null
let windowOne = null
let windowTwo = null
let orderA = null
let orderB = null
const checks = []
const failures = []

function check(name, condition, detail = null) {
  checks.push(name)
  if (condition) {
    console.log(`PASS ${name}`)
  } else {
    failures.push({ name, detail })
    console.error(`FAIL ${name}`, detail ?? '')
  }
}

async function request(path, { method = 'GET', token, body, shop = slug } = {}) {
  const headers = {
    'x-forwarded-for': '198.50.0.1',
    ...(shop ? { 'x-shop-slug': shop } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}),
  }
  const init = { method, headers }
  if (method !== 'GET' && body !== undefined) init.body = JSON.stringify(body)
  const response = await fetch(`${API}${path}`, init)
  const text = await response.text()
  let parsed = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = { raw: text.slice(0, 300) }
  }
  return { status: response.status, ok: response.ok, body: parsed }
}

async function login(email, pass, shop = slug) {
  const result = await request('/auth/login', {
    method: 'POST',
    body: { email, password: pass },
    shop,
  })
  return { ...result, token: result.body?.data?.accessToken ?? '' }
}

async function cleanup() {
  if (!shopId) return
  await prisma.paymentLedgerEntry.deleteMany({ where: { shopId } })
  await prisma.payment.deleteMany({ where: { order: { shopId } } })
  await prisma.order.deleteMany({ where: { shopId } })
  await prisma.shop.deleteMany({ where: { id: shopId } })
  await prisma.user.deleteMany({ where: { email: ownerEmail } })
  console.log(`CLEANUP ${slug}`)
  shopId = null
}

function findBrowserExecutable() {
  return [
    process.env.SMOKE_BROWSER_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]
    .filter(Boolean)
    .find((candidate) => existsSync(candidate))
}

async function runBrowserFlow(ownerToken) {
  const executablePath = findBrowserExecutable()
  check('browser executable found', Boolean(executablePath), executablePath)
  if (!executablePath) return

  const browser = await chromium.launch({ executablePath, headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const runtimeErrors = []
  const serverErrors = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })

  try {
    await page.goto(`${WEB}/shop/${slug}/product/flow-cake`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /add to bag/i }).first().waitFor({ timeout: 20_000 })
    await page.getByRole('button', { name: /add to bag/i }).first().click()
    await page.getByText('Proceed to checkout').click()
    await page.waitForURL(/\/checkout/, { timeout: 15_000 })

    await page.locator('#checkout-name').fill('Browser Flow Customer')
    await page.locator('#checkout-phone').fill('9876505678')
    await page.locator('#checkout-email').fill('browser-flow@example.test')
    await page.getByRole('button', { name: /continue to fulfilment/i }).click()

    const slot = page
      .locator('button')
      .filter({ hasText: /left/ })
      .filter({ hasNotText: /slots/ })
      .first()
    await slot.waitFor({ timeout: 15_000 })
    await slot.click()

    const beforeOrderCount = await prisma.order.count({
      where: { shopId, customerPhone: '9876505678' },
    })
    const [intentResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().includes('/checkout/payment-intent') &&
          response.request().method() === 'POST',
        { timeout: 30_000 },
      ),
      page.getByRole('button', { name: /continue to payment/i }).click(),
    ])
    const intentBody = await intentResponse.json().catch(() => null)
    const intent = intentBody?.data ?? null
    check(
      'payment details load before order creation',
      intentResponse.status() === 200 &&
        Boolean(intent?.reference) &&
        intent?.amountPaise > 0 &&
        String(intent?.upiUri ?? '').startsWith('upi://pay'),
      { status: intentResponse.status(), body: intentBody },
    )
    await page.locator('#checkout-utr').waitFor({ timeout: 20_000 })
    const beforeCount = await prisma.order.count({
      where: { shopId, customerPhone: '9876505678' },
    })
    check(
      'order is not created before the UTR step',
      /\/checkout/.test(page.url()) && beforeCount === beforeOrderCount,
      { url: page.url(), beforeCount, beforeOrderCount },
    )

    const utr = `UIB${stamp}${Date.now().toString().slice(-6)}`.toUpperCase()
    await page.locator('#checkout-utr').fill(utr)
    await page.locator('input[type="checkbox"]').check()

    const [placedResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().includes('/checkout/place-order') && response.request().method() === 'POST',
        { timeout: 30_000 },
      ),
      page.getByRole('button', { name: /place order/i }).click(),
    ])
    const placedBody = await placedResponse.json().catch(() => null)
    const browserOrder = placedBody?.data?.order ?? null
    check(
      'browser checkout sends the order after the payment reference',
      placedResponse.status() === 201 &&
        Boolean(browserOrder?.code) &&
        browserOrder?.paymentStatus === 'AWAITING_VERIFICATION',
      { status: placedResponse.status(), body: placedBody },
    )
    await page.waitForURL(/\/order\//, { timeout: 20_000 })

    if (browserOrder?.code) {
      await page.waitForTimeout(500)
      const payment = await prisma.payment.findFirst({
        where: { order: { code: browserOrder.code, shopId } },
      })
      const placedOrder = await prisma.order.findUnique({ where: { code: browserOrder.code } })
      check(
        'payment reference and UTR reach review with the order',
        payment?.status === 'AWAITING_VERIFICATION' &&
          payment?.utr === utr &&
          payment?.reference === intent?.reference &&
          placedOrder?.paymentStatus === 'AWAITING_VERIFICATION',
        { payment, order: placedOrder, intent },
      )
      const orderText = await page.locator('body').innerText()
      check(
        'order page shows the payment under review',
        /under review|awaiting|with us/i.test(orderText) &&
          new RegExp(browserOrder.code).test(orderText),
        orderText.slice(0, 300),
      )

      if (payment) {
        const approved = await request(`/admin/payments/${payment.id}/approve`, {
          method: 'POST',
          token: ownerToken,
          body: { note: 'Browser flow verification' },
        })
        check('studio can verify the browser payment', approved.ok, approved)
        const confirmed = await prisma.order.findUnique({ where: { code: browserOrder.code } })
        check(
          'verified order becomes confirmed',
          confirmed?.status === 'CONFIRMED' && confirmed?.paidPaise === payment.amountPaise,
          confirmed,
        )

        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(800)
        const text = await page.locator('body').innerText()
        check(
          'order page shows the verified status',
          /confirmed|preparing/i.test(text) && new RegExp(browserOrder.code).test(text),
          text.slice(0, 250),
        )
      }
    }

    check('browser flow has no runtime errors', runtimeErrors.length === 0, runtimeErrors)
    check('browser flow has no server errors', serverErrors.length === 0, serverErrors)
  } finally {
    await context.close()
    await browser.close()
  }
}

function orderPayload({ date, windowId, paymentChoice = 'ADVANCE' }) {
  return {
    items: [{ productId: productId, quantity: 1, selections: {} }],
    fulfilment: 'PICKUP',
    customer,
    pickup: { date, windowId },
    paymentChoice,
  }
}

let productId = null

try {
  const platformLogin = await login('admin@cakeatelier.test', 'Platform@12345', null)
  check('platform login', platformLogin.ok && platformLogin.token, platformLogin)
  const platformToken = platformLogin.token

  const created = await request('/platform/shops', {
    method: 'POST',
    token: platformToken,
    shop: null,
    body: {
      name: 'Flow Check Bakery',
      slug,
      ownerName: 'Flow Owner',
      ownerEmail,
      ownerPassword: password,
      planCode: 'growth',
      status: 'ACTIVE',
    },
  })
  shopId = created.body?.data?.shop?.id ?? null
  check('disposable bakery created', created.ok && shopId, created)

  const ownerLogin = await login(ownerEmail, password, slug)
  check('owner login', ownerLogin.ok && ownerLogin.token, ownerLogin)
  const ownerToken = ownerLogin.token

  const shop = await prisma.shop.findUnique({ where: { id: shopId } })
  await prisma.shop.update({
    where: { id: shopId },
    data: {
      checkoutMode: 'BOTH',
      status: 'ACTIVE',
      upiId: 'flow@upi',
      upiName: 'Flow Check Bakery',
    },
  })
  windowOne = await prisma.pickupWindow.create({
    data: {
      shopId,
      label: '10:00 – 12:00',
      startMinute: 600,
      endMinute: 720,
      capacity: 1,
      deliveryCapacity: 1,
      deliveryEnabled: true,
      position: 0,
    },
  })
  windowTwo = await prisma.pickupWindow.create({
    data: {
      shopId,
      label: '12:00 – 14:00',
      startMinute: 720,
      endMinute: 840,
      capacity: 2,
      deliveryCapacity: 1,
      deliveryEnabled: true,
      position: 1,
    },
  })
  const product = await prisma.product.create({
    data: {
      shopId,
      name: 'Flow Cake',
      slug: 'flow-cake',
      status: 'ACTIVE',
      basePricePaise: 100000,
      preparationDays: shop.preparationLeadDays,
    },
  })
  productId = product.id
  await prisma.deliveryZone.create({
    data: {
      shopId,
      pincode: '411001',
      area: 'Flow Area',
      minOrderPaise: 30000,
      feePaise: 5000,
      etaMinutes: 120,
      preparationLeadDays: shop.preparationLeadDays + 3,
      isActive: true,
    },
  })

  const pickupDays = await request('/storefront/pickup-days?days=21', { shop: slug })
  const pickupDay = pickupDays.body?.data?.days?.find((day) =>
    day.slots.some((slot) => slot.id === windowOne.id && slot.left > 0),
  )
  check('pickup availability opens', Boolean(pickupDay), pickupDays)
  const pickupDate = pickupDay.date

  const quote = await request('/checkout/calculate', {
    method: 'POST',
    body: {
      items: [{ productId, quantity: 1, selections: {} }],
      fulfilment: 'PICKUP',
    },
  })
  check('checkout quote', quote.ok && quote.body?.data?.totals?.totalPaise === 100000, quote)

  const placedA = await request('/checkout/place-order', {
    method: 'POST',
    body: orderPayload({ date: pickupDate, windowId: windowOne.id }),
  })
  orderA = placedA.body?.data?.order ?? null
  check('order placed', placedA.status === 201 && orderA?.status === 'PAYMENT_REVIEW', placedA)

  const pickupFull = await request('/checkout/place-order', {
    method: 'POST',
    body: orderPayload({ date: pickupDate, windowId: windowOne.id }),
  })
  check(
    'full pickup window rejected',
    pickupFull.status === 409 && pickupFull.body?.error?.code === 'PICKUP_FULL',
    pickupFull,
  )

  const placedB = await request('/checkout/place-order', {
    method: 'POST',
    body: orderPayload({ date: pickupDate, windowId: windowTwo.id }),
  })
  orderB = placedB.body?.data?.order ?? null
  check('second order placed', placedB.status === 201, placedB)

  // An expired hold must not be renewed if another customer has taken the slot.
  await prisma.pickupReservation.update({
    where: { orderId: orderA.id },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  })
  const placedAfterExpiry = await request('/checkout/place-order', {
    method: 'POST',
    body: orderPayload({ date: pickupDate, windowId: windowOne.id }),
  })
  check('expired pickup hold frees the slot', placedAfterExpiry.status === 201, placedAfterExpiry)
  const expiredProof = await request(`/orders/${orderA.code}/payment-proof`, {
    method: 'POST',
    body: {
      phone: customerPhone,
      utr: `UIX${stamp}${Date.now().toString().slice(-6)}`.toUpperCase(),
    },
  })
  check(
    'expired hold cannot be renewed for a full slot',
    expiredProof.status === 409 && expiredProof.body?.error?.code === 'PICKUP_FULL',
    expiredProof,
  )

  const limitSet = await request(`/platform/shops/${shopId}/entitlements`, {
    method: 'PATCH',
    token: platformToken,
    shop: null,
    body: { features: {}, limits: { monthly_orders: 2 }, replace: true },
  })
  check('monthly order limit set', limitSet.ok, limitSet)
  await prisma.pickupWindow.update({ where: { id: windowOne.id }, data: { capacity: 10 } })
  const limitHit = await request('/checkout/place-order', {
    method: 'POST',
    body: orderPayload({ date: pickupDate, windowId: windowOne.id }),
  })
  check(
    'monthly order limit enforced',
    limitHit.status === 403 &&
      limitHit.body?.error?.code === 'PLAN_LIMIT_REACHED' &&
      /contact the bakery/i.test(limitHit.body?.error?.message ?? ''),
    limitHit,
  )
  const limitReset = await request(`/platform/shops/${shopId}/entitlements`, {
    method: 'PATCH',
    token: platformToken,
    shop: null,
    body: { features: {}, limits: {}, replace: true },
  })
  check('monthly order limit reset', limitReset.ok, limitReset)

  const deliveryDays = await request('/storefront/delivery-options?pincode=411001&days=21', { shop: slug })
  const deliveryDay = deliveryDays.body?.data?.delivery?.days?.find((day) =>
    day.slots.some((slot) => slot.id === windowOne.id && slot.left > 0),
  )
  check('delivery availability opens', Boolean(deliveryDay), deliveryDays)
  const deliveryDate = deliveryDay.date
  const deliveryAddress = {
    line1: 'Flat 2, Flow Court',
    area: 'Flow Area',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
  }

  const deliveryOrderPayload = (windowId, phone) => ({
    items: [{ productId, quantity: 1, selections: {} }],
    fulfilment: 'DELIVERY',
    customer: { ...customer, phone },
    delivery: { date: deliveryDate, windowId, address: deliveryAddress },
    paymentChoice: 'ADVANCE',
  })

  const deliveryCustomerPhone = '9876506789'
  const placedDelivery = await request('/checkout/place-order', {
    method: 'POST',
    body: deliveryOrderPayload(windowTwo.id, deliveryCustomerPhone),
  })
  const deliveryOrder = placedDelivery.body?.data?.order ?? null
  check('delivery order placed', placedDelivery.status === 201 && deliveryOrder?.code, placedDelivery)

  if (deliveryOrder) {
    const deliveryUtr = `UID${stamp}${Date.now().toString().slice(-6)}`.toUpperCase()
    const proof = await request(`/orders/${deliveryOrder.code}/payment-proof`, {
      method: 'POST',
      body: { phone: deliveryCustomerPhone, utr: deliveryUtr },
    })
    check('delivery payment proof accepted', proof.ok, proof)
    const deliveryPayment = await prisma.payment.findFirst({
      where: { order: { code: deliveryOrder.code, shopId } },
    })
    const deliveryApproved = await request(`/admin/payments/${deliveryPayment.id}/approve`, {
      method: 'POST',
      token: ownerToken,
      body: { note: 'Delivery flow verification' },
    })
    check('delivery payment approved', deliveryApproved.ok, deliveryApproved)
    const confirmedDelivery = await prisma.order.findUnique({
      where: { code: deliveryOrder.code },
      include: { deliveryReservation: true },
    })
    check(
      'delivery reservation confirmed after payment',
      confirmedDelivery.status === 'CONFIRMED' &&
        confirmedDelivery.deliveryReservation?.status === 'CONFIRMED' &&
        confirmedDelivery.deliveryReservation?.expiresAt === null,
      confirmedDelivery,
    )
  }

  const rejectPhone = '9876507890'
  const placedRejected = await request('/checkout/place-order', {
    method: 'POST',
    body: deliveryOrderPayload(windowOne.id, rejectPhone),
  })
  const rejectedOrder = placedRejected.body?.data?.order ?? null
  check('second delivery order placed', placedRejected.status === 201, placedRejected)
  if (rejectedOrder) {
    const rejectUtr = `UIR${stamp}${Date.now().toString().slice(-6)}`.toUpperCase()
    await request(`/orders/${rejectedOrder.code}/payment-proof`, {
      method: 'POST',
      body: { phone: rejectPhone, utr: rejectUtr },
    })
    const rejectedPayment = await prisma.payment.findFirst({
      where: { order: { code: rejectedOrder.code, shopId } },
    })
    const rejected = await request(`/admin/payments/${rejectedPayment.id}/reject`, {
      method: 'POST',
      token: ownerToken,
      body: { note: 'Test rejection releases the delivery hold' },
    })
    check('delivery payment can be rejected', rejected.ok, rejected)
    const afterReject = await prisma.order.findUnique({
      where: { code: rejectedOrder.code },
      include: { deliveryReservation: true },
    })
    check(
      'rejected delivery proof releases its hold',
      afterReject.deliveryReservation?.status === 'RELEASED',
      afterReject,
    )
  }

  const tooSoon = await request(`/orders/${orderA.code}/reschedule-requests`, {
    method: 'POST',
    body: {
      phone: customerPhone,
      fulfilment: 'DELIVERY',
      date: pickupDate,
      windowId: windowOne.id,
      address: deliveryAddress,
    },
  })
  check(
    'delivery zone lead time is enforced',
    tooSoon.status === 400 &&
      ['RESCHEDULE_TOO_SOON', 'DELIVERY_TOO_SOON'].includes(tooSoon.body?.error?.code),
    tooSoon,
  )
  if (tooSoon.status === 201 && tooSoon.body?.data?.request?.id) {
    await request(
      `/orders/${orderA.code}/reschedule-requests/${tooSoon.body.data.request.id}/cancel`,
      { method: 'POST', body: { phone: customerPhone } },
    )
  }

  const requested = await request(`/orders/${orderA.code}/reschedule-requests`, {
    method: 'POST',
    body: {
      phone: customerPhone,
      fulfilment: 'DELIVERY',
      date: deliveryDate,
      windowId: windowOne.id,
      address: deliveryAddress,
    },
  })
  check('customer can request pickup to delivery', requested.status === 201, requested)

  const pending = await request('/admin/reschedules?status=PENDING', { token: ownerToken })
  const requestRow = pending.body?.data?.requests?.find((row) => row.order?.code === orderA.code)
  check('change request reaches studio', Boolean(requestRow), pending)

  if (requestRow) {
    const approved = await request(`/admin/reschedules/${requestRow.id}/approve`, {
      method: 'POST',
      token: ownerToken,
      body: { adminNote: 'Flow check approval' },
    })
    check('studio can approve change', approved.ok && approved.body?.data?.request?.status === 'APPROVED', approved)
  }

  const afterDelivery = await prisma.order.findUnique({
    where: { id: orderA.id },
    include: { pickupReservation: true, deliveryReservation: true },
  })
  check(
    'order switched to delivery',
    afterDelivery.fulfilment === 'DELIVERY' &&
      Boolean(afterDelivery.deliveryDate) &&
      !afterDelivery.pickupDate &&
      Boolean(afterDelivery.deliveryAddress),
    afterDelivery,
  )
  check(
    'reservations moved to delivery',
    !afterDelivery.pickupReservation && Boolean(afterDelivery.deliveryReservation),
    afterDelivery,
  )
  check(
    'delivery fee added once',
    afterDelivery.deliveryFeePaise === 5000 &&
      afterDelivery.totalPaise === 105000 &&
      afterDelivery.balancePaise === 105000,
    {
      fee: afterDelivery.deliveryFeePaise,
      total: afterDelivery.totalPaise,
      balance: afterDelivery.balancePaise,
    },
  )

  const backToPickup = await request(`/admin/reschedules/orders/${orderA.code}`, {
    method: 'POST',
    token: ownerToken,
    body: { fulfilment: 'PICKUP', date: pickupDate, windowId: windowTwo.id },
  })
  check('studio can switch back to pickup', backToPickup.ok, backToPickup)

  const adminTooSoon = await request(`/admin/reschedules/orders/${orderA.code}`, {
    method: 'POST',
    token: ownerToken,
    body: {
      fulfilment: 'DELIVERY',
      date: pickupDate,
      windowId: windowOne.id,
      address: deliveryAddress,
    },
  })
  check(
    'studio direct move honors delivery lead time',
    adminTooSoon.status === 400 &&
      ['RESCHEDULE_TOO_SOON', 'DELIVERY_TOO_SOON'].includes(adminTooSoon.body?.error?.code),
    adminTooSoon,
  )

  await prisma.shop.update({ where: { id: shopId }, data: { checkoutMode: 'PICKUP_ONLY' } })
  const blockedByMode = await request(`/admin/reschedules/orders/${orderB.code}`, {
    method: 'POST',
    token: ownerToken,
    body: {
      fulfilment: 'DELIVERY',
      date: deliveryDate,
      windowId: windowOne.id,
      address: deliveryAddress,
    },
  })
  check(
    'pickup-only bakery refuses a delivery reschedule',
    blockedByMode.status === 400 && blockedByMode.body?.error?.code === 'FULFILMENT_DISABLED',
    blockedByMode,
  )
  await prisma.shop.update({ where: { id: shopId }, data: { checkoutMode: 'BOTH' } })

  const afterPickup = await prisma.order.findUnique({
    where: { id: orderA.id },
    include: { pickupReservation: true, deliveryReservation: true },
  })
  check(
    'delivery fee removed on pickup',
    afterPickup.fulfilment === 'PICKUP' &&
      afterPickup.deliveryFeePaise === 0 &&
      afterPickup.totalPaise === 100000 &&
      Boolean(afterPickup.pickupReservation) &&
      !afterPickup.deliveryReservation,
    afterPickup,
  )

  const orderLimitView = await prisma.order.count({ where: { shopId } })
  check('orders visible in tenant', orderLimitView >= 2, { count: orderLimitView })

  await runBrowserFlow(ownerToken)
} catch (error) {
  failures.push({ name: 'probe crashed', detail: error.stack })
  console.error(error)
} finally {
  await cleanup()
  await prisma.$disconnect()
}

console.log(`\nSUMMARY ${failures.length === 0 ? 'PASS' : 'FAIL'} — ${checks.length} checks, ${failures.length} failures`)
if (failures.length) {
  console.log(JSON.stringify(failures, null, 2))
  process.exitCode = 1
}
