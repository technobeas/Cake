import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { addDaysISO, dateToISO, isoToDate, todayISO } from '../../lib/dates.js'

const LIVE_STATUSES = ['PAYMENT_REVIEW', 'CONFIRMED', 'PREPARING', 'READY', 'AWAITING_BALANCE']

function keyForDate(value, timezone) {
  if (!value) return null
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(value))
  } catch {
    return dateToISO(new Date(value))
  }
}

export function resolveRange(query, shop) {
  const today = todayISO(shop.timezone)
  const to = query.to || today
  const from = query.from || addDaysISO(to, -29)
  const start = isoToDate(from)
  const end = isoToDate(to)
  if (!start || !end || start > end) {
    throw ApiError.badRequest('INVALID_RANGE', 'Choose a valid report date range.')
  }
  if (Math.round((end - start) / 86_400_000) > 366) {
    throw ApiError.badRequest('RANGE_TOO_LARGE', 'Reports cover at most 366 days at a time.')
  }
  return { from, to, start, end }
}

export async function buildReport(shop, { from, to, start, end }) {
  const [orders, expenses, customRequests, newCustomers] = await Promise.all([
    prisma.order.findMany({
      where: {
        shopId: shop.id,
        placedAt: { gte: start, lt: new Date(end.getTime() + 86_400_000) },
      },
      include: { items: true, payments: true },
      orderBy: { placedAt: 'asc' },
    }),
    prisma.expense.findMany({
      where: { shopId: shop.id, spentOn: { gte: start, lte: end } },
      include: { category: true },
    }),
    prisma.customCakeRequest.count({
      where: { shopId: shop.id, createdAt: { gte: start, lt: new Date(end.getTime() + 86_400_000) } },
    }),
    prisma.customerProfile.count({
      where: { shopId: shop.id, createdAt: { gte: start, lt: new Date(end.getTime() + 86_400_000) } },
    }),
  ])

  const reportable = orders.filter((order) => !['CANCELLED', 'REFUNDED'].includes(order.status))
  const completed = orders.filter((order) => order.status === 'COMPLETED')
  const cancelled = orders.filter((order) => ['CANCELLED', 'REFUNDED'].includes(order.status))

  const daily = new Map()
  for (let cursor = new Date(start); cursor <= end; cursor = new Date(cursor.getTime() + 86_400_000)) {
    const key = dateToISO(cursor)
    daily.set(key, { date: key, orders: 0, completed: 0, revenuePaise: 0, collectedPaise: 0 })
  }

  const products = new Map()
  const customers = new Map()
  const paymentMethods = new Map()
  let revenuePaise = 0
  let collectedPaise = 0
  let outstandingPaise = 0
  let itemsSold = 0
  let discountPaise = 0
  let deliveryFeePaise = 0

  for (const order of orders) {
    const dayKey = keyForDate(order.placedAt, shop.timezone)
    const day = daily.get(dayKey)
    if (day) day.orders += 1

    if (['CANCELLED', 'REFUNDED'].includes(order.status)) continue

    revenuePaise += order.totalPaise
    collectedPaise += order.paidPaise
    outstandingPaise += Math.max(0, order.totalPaise - order.paidPaise)
    discountPaise += order.discountPaise + order.loyaltyDiscountPaise
    deliveryFeePaise += order.deliveryFeePaise
    if (order.status === 'COMPLETED') {
      if (day) day.completed += 1
    }
    if (day) {
      day.revenuePaise += order.totalPaise
      day.collectedPaise += order.paidPaise
    }

    for (const item of order.items) {
      itemsSold += item.quantity
      const key = item.productId ?? item.slug
      const entry = products.get(key) ?? {
        productId: item.productId,
        name: item.name,
        slug: item.slug,
        quantity: 0,
        revenuePaise: 0,
        orders: 0,
      }
      entry.quantity += item.quantity
      entry.revenuePaise += item.totalPaise
      entry.orders += 1
      products.set(key, entry)
    }

    const customerKey = order.customerId ?? order.customerPhone
    const customer = customers.get(customerKey) ?? {
      customerId: order.customerId,
      name: order.customerName,
      phone: order.customerPhone,
      orders: 0,
      spendPaise: 0,
      lastOrderAt: order.placedAt,
    }
    customer.orders += 1
    customer.spendPaise += order.totalPaise
    if (new Date(order.placedAt) > new Date(customer.lastOrderAt)) {
      customer.lastOrderAt = order.placedAt
    }
    customers.set(customerKey, customer)

    for (const payment of order.payments) {
      if (payment.status !== 'APPROVED') continue
      const key = payment.method
      const entry = paymentMethods.get(key) ?? { method: key, count: 0, amountPaise: 0 }
      entry.count += 1
      entry.amountPaise += payment.amountPaise
      paymentMethods.set(key, entry)
    }
  }

  const expensesByCategory = new Map()
  let expensesPaise = 0
  for (const expense of expenses) {
    expensesPaise += expense.amountPaise
    const key = expense.category?.name ?? 'Other'
    const entry = expensesByCategory.get(key) ?? { name: key, amountPaise: 0, count: 0 }
    entry.amountPaise += expense.amountPaise
    entry.count += 1
    expensesByCategory.set(key, entry)
  }

  const productRows = [...products.values()].sort((a, b) => b.revenuePaise - a.revenuePaise)
  const customerRows = [...customers.values()].sort((a, b) => b.spendPaise - a.spendPaise)

  return {
    range: { from, to },
    generatedAt: new Date().toISOString(),
    summary: {
      orders: orders.length,
      completed: completed.length,
      cancelled: cancelled.length,
      live: orders.filter((order) => LIVE_STATUSES.includes(order.status)).length,
      revenuePaise,
      collectedPaise,
      outstandingPaise,
      averageOrderPaise:
        reportable.length > 0 ? Math.round(revenuePaise / reportable.length) : 0,
      itemsSold,
      customers: customerRows.length,
      newCustomers,
      customRequests,
      discountPaise,
      deliveryFeePaise,
      expensesPaise,
      estimatedProfitPaise: revenuePaise - expensesPaise,
      marginPercent:
        revenuePaise > 0
          ? Math.round(((revenuePaise - expensesPaise) / revenuePaise) * 1000) / 10
          : 0,
    },
    daily: [...daily.values()],
    products: productRows.slice(0, 50),
    customers: customerRows.slice(0, 50),
    paymentMethods: [...paymentMethods.values()].sort((a, b) => b.amountPaise - a.amountPaise),
    expenses: {
      totalPaise: expensesPaise,
      categories: [...expensesByCategory.values()].sort((a, b) => b.amountPaise - a.amountPaise),
    },
    statusMix: ['PAYMENT_REVIEW', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'].map(
      (status) => ({
        status,
        count: orders.filter((order) => order.status === status).length,
      }),
    ),
    note: 'Estimated profit compares net sales with recorded expenses. It is not an audited accounting statement.',
  }
}

function csvCell(value) {
  const text = value == null ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function rowsToCsv(headers, rows) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')
}

export function reportCsv(report, type) {
  if (type === 'orders') {
    return rowsToCsv(
      ['Order', 'Placed', 'Customer', 'Phone', 'Fulfilment', 'Status', 'Payment', 'Total', 'Paid', 'Balance'],
      report.orders.map((order) => [
        order.code,
        dateToISO(new Date(order.placedAt)),
        order.customerName,
        order.customerPhone,
        order.fulfilment,
        order.status,
        order.paymentStatus,
        (order.totalPaise / 100).toFixed(2),
        (order.paidPaise / 100).toFixed(2),
        (order.balancePaise / 100).toFixed(2),
      ]),
    )
  }
  if (type === 'products') {
    return rowsToCsv(
      ['Product', 'Slug', 'Quantity', 'Orders', 'Revenue'],
      report.products.map((product) => [
        product.name,
        product.slug,
        product.quantity,
        product.orders,
        (product.revenuePaise / 100).toFixed(2),
      ]),
    )
  }
  if (type === 'customers') {
    return rowsToCsv(
      ['Customer', 'Phone', 'Orders', 'Spend', 'Last order'],
      report.customers.map((customer) => [
        customer.name,
        customer.phone,
        customer.orders,
        (customer.spendPaise / 100).toFixed(2),
        dateToISO(new Date(customer.lastOrderAt)),
      ]),
    )
  }
  return rowsToCsv(
    ['Date', 'Orders', 'Completed', 'Revenue', 'Collected'],
    report.daily.map((day) => [
      day.date,
      day.orders,
      day.completed,
      (day.revenuePaise / 100).toFixed(2),
      (day.collectedPaise / 100).toFixed(2),
    ]),
  )
}

export async function exportReport(shop, query) {
  const range = resolveRange(query, shop)
  const report = await buildReport(shop, range)
  const includeOrders = query.type === 'orders' || query.type === 'all'
  if (includeOrders) {
    const orders = await prisma.order.findMany({
      where: {
        shopId: shop.id,
        placedAt: { gte: range.start, lt: new Date(range.end.getTime() + 86_400_000) },
      },
      orderBy: { placedAt: 'asc' },
    })
    report.orders = orders
  }
  const type = ['daily', 'products', 'customers', 'orders'].includes(query.type)
    ? query.type
    : 'daily'
  return { csv: reportCsv(report, type), type, range }
}
