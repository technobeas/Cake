import { formatLongDate, fromISODate } from '../../design-system/utilities/dates'

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

function money(paise) {
  return inr.format(Math.round(Number(paise || 0) / 100))
}

function paymentLabel(status) {
  return status?.replaceAll('_', ' ').toLowerCase() || 'unknown'
}

function optionLine(item) {
  return (item.options ?? [])
    .map((option) => `${option.optionName}: ${(option.values ?? []).map((v) => v.label).join(', ')}`)
    .join(' · ')
}

export function downloadOrderReceipt(order, shopName = 'The Cake Atelier') {
  const lines = [
    shopName,
    'Order receipt',
    '',
    `Order: ${order.code}`,
    `Placed: ${new Date(order.placedAt).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })}`,
    `Order status: ${order.status.replaceAll('_', ' ').toLowerCase()}`,
    `Payment status: ${order.paymentStatus.replaceAll('_', ' ').toLowerCase()}`,
    '',
    'CUSTOMER',
    order.customer?.name || '—',
    order.customer?.phone || '',
    order.customer?.email || '',
    '',
    'ITEMS',
  ]

  for (const item of order.items ?? []) {
    lines.push(
      `${item.quantity} × ${item.name} — ${money(item.totalPaise)}`,
      ...(optionLine(item) ? [`  ${optionLine(item)}`] : []),
      ...(item.message ? [`  Message: ${item.message}`] : []),
      ...(item.notes ? [`  Notes: ${item.notes}`] : []),
    )
  }

  lines.push(
    '',
    'TOTALS',
    `Subtotal: ${money(order.totals?.subtotalPaise)}`,
    ...(order.coupon ? [`Coupon ${order.coupon.code}: −${money(order.totals?.discountPaise)}`] : []),
    `Total: ${money(order.totals?.totalPaise)}`,
    `Paid: ${money(order.totals?.paidPaise)}`,
    `Balance: ${money(order.totals?.balancePaise)}`,
  )

  if (order.pickup) {
    const pickupDate = order.pickup.date
      ? fromISODate(String(order.pickup.date).slice(0, 10))
      : null
    lines.push(
      '',
      'PICKUP',
      pickupDate ? formatLongDate(pickupDate) : order.pickup.date,
      order.pickup.window?.label || '',
      order.pickup.instructions || '',
    )
  }

  if ((order.payments ?? []).length > 0) {
    lines.push('', 'PAYMENT HISTORY')
    for (const payment of order.payments) {
      lines.push(
        `${payment.kind} · ${money(payment.amountPaise)} · ${paymentLabel(payment.status)}` +
          `${payment.utr ? ` · UTR ${payment.utr}` : ''}`,
      )
    }
  }

  lines.push('', 'This is an order receipt, not a tax invoice.')
  const text = lines.filter((line) => line !== undefined).join('\n')
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `receipt-${order.code}.txt`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
