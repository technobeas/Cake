import { formatLongDate, fromISODate } from '../../design-system/utilities/dates'
import { buildKitchenPlanData } from './kitchenSheet'

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const KITCHEN_STATUS = {
  QUEUED: 'In queue',
  PREPARING: 'Preparing',
  DECORATING: 'Decorating',
  QUALITY_CHECK: 'Quality check',
  READY: 'Ready',
}

const PAYMENT_KIND = {
  UPI: 'UPI',
  CASH: 'Cash',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank transfer',
  ADVANCE: 'Advance',
  BALANCE: 'Balance',
  REFUND: 'Refund',
}

function money(paise) {
  return inr.format(Math.round(Number(paise || 0) / 100))
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function multiline(value) {
  return escapeHtml(value).replaceAll('\n', '<br />')
}

function dateTime(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

function humanize(value) {
  const text = String(value ?? '')
    .replaceAll('_', ' ')
    .trim()
    .toLowerCase()
  if (!text) return '—'
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function paymentKind(value) {
  const key = String(value ?? '').trim().toUpperCase()
  return PAYMENT_KIND[key] ?? humanize(value)
}

function optionLine(item) {
  return (item.options ?? [])
    .map((option) => `${option.optionName}: ${(option.values ?? []).map((v) => v.label).join(', ')}`)
    .join(' · ')
}

function metaRow(label, value) {
  if (value === undefined || value === null || value === '') return ''
  return `<div class="meta-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`
}

function totalRow(label, value, className = '') {
  return `<div class="total-row ${className}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`
}

function receiptBody(order) {
  const customer = order.customer ?? {}
  const totals = order.totals ?? {}
  const balance = Number(totals.balancePaise || 0)

  const itemRows = (order.items ?? [])
    .map((item) => {
      const details = [
        optionLine(item)
          ? `<p class="detail"><span class="detail-label">Build</span>${escapeHtml(optionLine(item))}</p>`
          : '',
        item.message
          ? `<p class="detail"><span class="detail-label">Message</span>“${escapeHtml(item.message)}”</p>`
          : '',
        item.notes
          ? `<p class="detail"><span class="detail-label">Notes</span>${multiline(item.notes)}</p>`
          : '',
      ].join('')
      return `<tr>
        <td>
          <p class="item-name">${escapeHtml(item.name)}</p>
          ${details}
        </td>
        <td class="qty center">×${escapeHtml(item.quantity)}</td>
        <td class="amount">${money(item.totalPaise)}</td>
      </tr>`
    })
    .join('')

  const customerRows = [
    metaRow('Name', customer.name),
    metaRow('Phone', customer.phone),
    metaRow('Email', customer.email),
  ].join('')

  const orderRows = [
    metaRow('Order', order.code),
    metaRow('Placed', dateTime(order.placedAt)),
    metaRow('Order status', humanize(order.status)),
    metaRow('Payment status', humanize(order.paymentStatus)),
    metaRow('Fulfilment', humanize(order.fulfilment)),
    metaRow('Source', humanize(order.source)),
  ].join('')

  const address = order.delivery?.address ?? {}
  const pickupPanel = order.pickup
    ? `<section class="panel">
        <h2>Pickup details</h2>
        ${metaRow(
          'Date',
          order.pickup.date
            ? formatLongDate(fromISODate(String(order.pickup.date).slice(0, 10)))
            : '—',
        )}
        ${metaRow('Window', order.pickup.window?.label)}
        ${metaRow('Address', order.pickup.address)}
        ${metaRow('Instructions', order.pickup.instructions)}
      </section>`
    : ''

  const deliveryPanel = order.delivery
    ? `<section class="panel">
        <h2>Delivery details</h2>
        ${metaRow(
          'Date',
          order.delivery.date
            ? formatLongDate(fromISODate(String(order.delivery.date).slice(0, 10)))
            : '—',
        )}
        ${metaRow('Window', order.delivery.window?.label)}
        ${metaRow('Address', [address.line1, address.line2].filter(Boolean).join(', '))}
        ${metaRow('Area', [address.area, address.landmark].filter(Boolean).join(' · '))}
        ${metaRow(
          'City',
          `${address.city || ''}, ${address.state || ''} ${address.pincode || ''}`.trim(),
        )}
        ${metaRow('ETA', order.delivery.eta)}
        ${metaRow('Map', address.mapUrl)}
        ${metaRow('Instructions', order.delivery.instructions)}
      </section>`
    : ''

  const totalRows = [
    totalRow('Subtotal', money(totals.subtotalPaise)),
    order.coupon
      ? totalRow(`Coupon · ${order.coupon.code}`, `−${money(totals.discountPaise)}`)
      : '',
    order.fulfilment === 'DELIVERY'
      ? totalRow(
          'Delivery',
          totals.deliveryFeePaise > 0 ? money(totals.deliveryFeePaise) : 'Complimentary',
        )
      : '',
    totalRow('Total', money(totals.totalPaise), 'grand'),
    totalRow('Paid', money(totals.paidPaise)),
    totalRow(balance > 0 ? 'Balance due' : 'Balance', money(totals.balancePaise), balance > 0 ? 'due' : ''),
  ].join('')

  const payments = (order.payments ?? []).length
    ? `<section class="panel">
        <h2>Payment history</h2>
        <table class="data-table">
          <thead>
            <tr>
              <th>Payment</th>
              <th>Status / reference</th>
              <th class="amount">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${(order.payments ?? [])
              .map(
                (payment) => `<tr>
                  <td><span class="item-name">${escapeHtml(paymentKind(payment.kind))}</span></td>
                  <td>
                    <span>${escapeHtml(humanize(payment.status))}</span>
                    ${payment.utr ? `<p class="detail">UTR ${escapeHtml(payment.utr)}</p>` : ''}
                  </td>
                  <td class="amount">${money(payment.amountPaise)}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </section>`
    : ''

  const history = (order.statusHistory ?? []).length
    ? `<section class="panel">
        <h2>Order timeline</h2>
        <table class="data-table">
          <thead>
            <tr>
              <th>Status</th>
              <th>When</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            ${(order.statusHistory ?? [])
              .map(
                (entry) => `<tr>
                  <td><span class="item-name">${escapeHtml(humanize(entry.status))}</span></td>
                  <td class="nowrap">${escapeHtml(dateTime(entry.createdAt))}</td>
                  <td>${escapeHtml(entry.note || '—')}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </section>`
    : ''

  const fulfilmentPanel = pickupPanel || deliveryPanel

  return `
    <div class="stat-grid">
      <div class="stat">
        <span>Order total</span>
        <strong>${money(totals.totalPaise)}</strong>
      </div>
      <div class="stat">
        <span>Paid</span>
        <strong>${money(totals.paidPaise)}</strong>
      </div>
      <div class="stat ${balance > 0 ? 'attention' : ''}">
        <span>${balance > 0 ? 'Balance due' : 'Balance'}</span>
        <strong>${money(totals.balancePaise)}</strong>
      </div>
    </div>

    <div class="two-col">
      <section class="panel">
        <h2>Customer</h2>
        ${customerRows || '<p class="muted">No customer details recorded.</p>'}
      </section>
      <section class="panel">
        <h2>Order information</h2>
        ${orderRows}
      </section>
    </div>

    <section class="panel items">
      <h2>Items</h2>
      <table class="data-table">
        <thead>
          <tr>
            <th>Item</th>
            <th class="center">Qty</th>
            <th class="amount">Amount</th>
          </tr>
        </thead>
        <tbody>${itemRows || '<tr><td colspan="3" class="muted">No items recorded.</td></tr>'}</tbody>
      </table>
    </section>

    <div class="${fulfilmentPanel ? 'two-col' : 'single-col'}">
      ${fulfilmentPanel}
      <section class="panel totals">
        <h2>Payment summary</h2>
        ${totalRows}
      </section>
    </div>

    ${order.notes ? `<section class="panel"><h2>Order notes</h2><p class="notes-text">${multiline(order.notes)}</p></section>` : ''}
    ${payments}
    ${history}
  `
}

function kitchenItem(item) {
  const options = (item.options ?? [])
    .map((option) => `${option.name}: ${(option.values ?? []).join(', ')}`)
    .filter((text) => !text.endsWith(': '))
  return `<div class="ticket-item">
    <span class="qty-badge">×${escapeHtml(item.quantity)}</span>
    <div class="ticket-item-body">
      <p class="ticket-item-name">${escapeHtml(item.name)}</p>
      ${options.length ? `<p class="option-line">${escapeHtml(options.join(' · '))}</p>` : ''}
      ${item.message ? `<p class="item-message">Message: “${escapeHtml(item.message)}”</p>` : ''}
      ${item.notes ? `<p class="item-note">${multiline(item.notes)}</p>` : ''}
    </div>
  </div>`
}

function kitchenTicket(ticket) {
  const window = ticket.serviceWindow ?? {}
  const ingredients = ticket.ingredients
  const isDelivery = ticket.fulfilment === 'DELIVERY'
  const priority = String(ticket.priority ?? 'NORMAL').toUpperCase()
  const priorityClass = priority.toLowerCase()

  let prepLabel = ticket.ingredientsChecked ? 'Checked' : 'Not checked'
  let prepClass = 'muted'
  if (ingredients?.status === 'SHORT') {
    const count = ingredients.shortages ? ` (${ingredients.shortages})` : ''
    prepLabel = `Short on stock${count}`
    prepClass = 'text-danger'
  } else if (ingredients?.status === 'NO_RECIPE') {
    prepLabel = 'Recipe not set'
    prepClass = 'text-warn'
  }

  const items = (ticket.items ?? []).map(kitchenItem).join('')
  const notes = [
    ticket.serviceInstructions
      ? `<div class="ticket-note"><b>${isDelivery ? 'Delivery instructions' : 'Pickup instructions'}</b> ${multiline(ticket.serviceInstructions)}</div>`
      : '',
    ticket.notes
      ? `<div class="ticket-note"><b>Order notes</b> ${multiline(ticket.notes)}</div>`
      : '',
  ]
    .filter(Boolean)
    .join('')

  return `<article class="ticket">
    <div class="ticket-head">
      <div class="ticket-id">
        <span class="ticket-code">${escapeHtml(ticket.code)}</span>
        <span class="pill ${escapeHtml(priorityClass)}">${escapeHtml(humanize(priority))}</span>
        <span class="pill ${isDelivery ? 'delivery' : 'pickup'}">${isDelivery ? 'Delivery' : 'Pickup'}</span>
      </div>
      <div class="ticket-window">
        <strong>${escapeHtml(window.label || 'Window not set')}</strong>
        ${
          window.deadline
            ? `<span>${isDelivery ? 'Out by' : 'Ready by'} ${escapeHtml(window.deadline)}</span>`
            : ''
        }
      </div>
    </div>
    <div class="ticket-body">
      <div class="ticket-facts">
        <div><b>Customer</b>${escapeHtml(ticket.customer?.name || '—')} · ${escapeHtml(ticket.customer?.phone || 'No phone')}</div>
        <div><b>Kitchen</b>${escapeHtml(KITCHEN_STATUS[ticket.kitchenStatus] ?? humanize(ticket.kitchenStatus))}</div>
        <div><b>Ingredients</b><span class="${prepClass}">${escapeHtml(prepLabel)}</span></div>
        <div><b>Service</b>${escapeHtml(formatLongDate(fromISODate(String(ticket.serviceDate).slice(0, 10))))}</div>
        ${ticket.destination ? `<div class="span-2"><b>Deliver to</b>${escapeHtml(ticket.destination)}</div>` : ''}
      </div>
      <div class="ticket-items">${items || '<p class="muted">No items recorded.</p>'}</div>
      ${notes ? `<div class="ticket-notes">${notes}</div>` : ''}
    </div>
  </article>`
}

function printDocument(title, body) {
  const win = window.open('', '_blank', 'width=920,height=760')
  if (!win) return false
  win.document.write(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>
          @page { size: A4; margin: 13mm 14mm 15mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          html { background: #fff; }
          body {
            margin: 0;
            color: #211c18;
            background: #fff;
            font: 11.5px/1.48 "Helvetica Neue", Arial, sans-serif;
          }
          h1 { margin: 0; font: 600 23px/1.15 Georgia, "Times New Roman", serif; letter-spacing: 0.005em; }
          h2 {
            margin: 0 0 8px;
            font: 700 8.5px/1.2 Arial, sans-serif;
            text-transform: uppercase;
            letter-spacing: 0.16em;
            color: #8a5a32;
          }
          p { margin: 0; }
          .doc-header {
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 24px;
            padding-bottom: 11px;
            margin-bottom: 13px;
            border-bottom: 2px solid #211c18;
          }
          .brand-mark {
            margin: 0 0 4px;
            font-size: 8.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.2em;
            color: #8a5a32;
          }
          .doc-subtitle { margin-top: 4px; color: #6d6259; font-size: 10px; }
          .doc-meta { flex-shrink: 0; text-align: right; font-size: 9px; line-height: 1.5; color: #6d6259; }
          .doc-type {
            display: inline-block;
            margin-bottom: 5px;
            padding: 3px 8px;
            border: 1px solid #d9d0c6;
            border-radius: 999px;
            color: #211c18;
            font-size: 7.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.13em;
          }
          .stat-grid {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 8px;
            margin-bottom: 11px;
          }
          .stat {
            padding: 8px 10px;
            border: 1px solid #ddd5cc;
            border-radius: 4px;
            background: #fbf9f6;
          }
          .stat span {
            display: block;
            margin-bottom: 3px;
            font-size: 7.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.13em;
            color: #7c7066;
          }
          .stat strong { display: block; font: 600 16px/1.15 Georgia, "Times New Roman", serif; }
          .stat strong.value-small { font: 600 11.5px/1.3 Arial, sans-serif; }
          .stat.attention { border-color: #dfc3ad; background: #fbf2eb; }
          .stat.attention strong { color: #8d3d1f; }
          .panel {
            margin-bottom: 10px;
            padding: 10px 12px;
            border: 1px solid #ddd5cc;
            border-radius: 4px;
            break-inside: avoid;
          }
          .panel.items { padding: 0; overflow: hidden; }
          .panel.items h2 { margin: 0; padding: 10px 12px 8px; border-bottom: 1px solid #e5ded6; }
          .two-col {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
            gap: 10px;
            align-items: start;
          }
          .single-col { display: grid; grid-template-columns: minmax(0, 1fr); }
          .meta-row {
            display: flex;
            justify-content: space-between;
            gap: 16px;
            padding: 4px 0;
            border-bottom: 1px dotted #e1dad2;
          }
          .meta-row:last-child { border-bottom: 0; }
          .meta-row span { flex-shrink: 0; color: #746960; }
          .meta-row strong { min-width: 0; font-weight: 600; text-align: right; word-break: break-word; }
          table { width: 100%; border-collapse: collapse; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; }
          .data-table th {
            padding: 6px 12px;
            border-bottom: 1px solid #ddd5cc;
            background: #faf7f3;
            color: #746960;
            font-size: 7.5px;
            font-weight: 700;
            text-align: left;
            text-transform: uppercase;
            letter-spacing: 0.12em;
          }
          .data-table td {
            padding: 8px 12px;
            border-bottom: 1px solid #eee8e1;
            vertical-align: top;
          }
          .data-table tr:last-child td { border-bottom: 0; }
          .center { text-align: center; }
          .amount { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
          .qty { width: 52px; white-space: nowrap; font-weight: 600; }
          .nowrap { white-space: nowrap; }
          .item-name { display: block; margin: 0; font-weight: 600; }
          .detail { margin: 3px 0 0; color: #5d544c; font-size: 10px; line-height: 1.45; }
          .detail-label {
            margin-right: 5px;
            color: #8b7d70;
            font-size: 7.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.1em;
          }
          .totals .total-row {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 16px;
            padding: 4px 0;
            font-size: 11px;
          }
          .totals .total-row span { color: #6d6259; }
          .totals .total-row strong { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
          .totals .total-row.grand {
            margin-top: 5px;
            padding-top: 8px;
            border-top: 2px solid #211c18;
            font-size: 14px;
          }
          .totals .total-row.grand span { color: #211c18; font-weight: 600; }
          .totals .total-row.due span, .totals .total-row.due strong { color: #8d2c2c; }
          .notes-text { color: #4f4740; white-space: pre-wrap; }
          .muted { color: #746960; }
          .doc-footer {
            display: flex;
            justify-content: space-between;
            gap: 20px;
            margin-top: 15px;
            padding-top: 8px;
            border-top: 1px solid #ddd5cc;
            color: #746960;
            font-size: 8.5px;
          }
          .day-block { margin-bottom: 13px; }
          .day-header {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 16px;
            padding-bottom: 5px;
            margin-bottom: 7px;
            border-bottom: 1.5px solid #211c18;
            break-after: avoid;
          }
          .day-title { display: flex; align-items: center; gap: 7px; font: 600 14px/1.2 Georgia, "Times New Roman", serif; }
          .day-meta { color: #746960; font-size: 9px; white-space: nowrap; }
          .ticket {
            margin-bottom: 8px;
            border: 1px solid #d7cec4;
            border-radius: 4px;
            break-inside: avoid;
          }
          .ticket-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 14px;
            padding: 7px 10px;
            border-bottom: 1px solid #e5ded6;
            background: #faf7f3;
          }
          .ticket-id { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
          .ticket-code {
            margin-right: 2px;
            color: #8a5a32;
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.06em;
          }
          .pill {
            display: inline-block;
            padding: 2px 6px;
            border: 1px solid #d9d0c6;
            border-radius: 999px;
            background: #fff;
            color: #514942;
            font-size: 7.5px;
            font-weight: 700;
            line-height: 1.25;
            text-transform: uppercase;
            letter-spacing: 0.09em;
            white-space: nowrap;
          }
          .pill.urgent { border-color: #d3a0a0; background: #fdf0f0; color: #8b2222; }
          .pill.high { border-color: #dfc58d; background: #fbf5e8; color: #795310; }
          .pill.low { color: #746960; }
          .pill.delivery { border-color: #b9cddd; background: #f1f6fa; color: #31536b; }
          .pill.today { border-color: #8a5a32; background: #8a5a32; color: #fff; }
          .ticket-window { flex-shrink: 0; text-align: right; }
          .ticket-window strong { display: block; font-size: 11.5px; line-height: 1.25; }
          .ticket-window span { display: block; margin-top: 2px; color: #746960; font-size: 8px; text-transform: uppercase; letter-spacing: 0.08em; }
          .ticket-body { padding: 7px 10px 8px; }
          .ticket-facts {
            display: grid;
            grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
            gap: 2px 16px;
            color: #4f4740;
            font-size: 9.5px;
          }
          .ticket-facts b {
            margin-right: 5px;
            color: #8b7d70;
            font-size: 7.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.09em;
          }
          .ticket-facts .span-2 { grid-column: 1 / -1; }
          .text-danger { color: #8b2222; font-weight: 700; }
          .text-warn { color: #795310; font-weight: 700; }
          .ticket-items { margin-top: 6px; padding-top: 5px; border-top: 1px dotted #d9d0c6; }
          .ticket-item { display: flex; gap: 7px; padding: 4px 0; break-inside: avoid; }
          .ticket-item + .ticket-item { border-top: 1px solid #f0ebe5; }
          .qty-badge {
            flex-shrink: 0;
            min-width: 24px;
            height: fit-content;
            padding: 2px 5px;
            border-radius: 999px;
            background: #211c18;
            color: #fff;
            font-size: 8px;
            font-weight: 700;
            text-align: center;
          }
          .ticket-item-body { min-width: 0; flex: 1; }
          .ticket-item-name { font-size: 10.5px; font-weight: 600; line-height: 1.35; }
          .option-line { margin-top: 1px; color: #5d544c; font-size: 9px; line-height: 1.4; }
          .item-message { margin-top: 2px; color: #7a4d24; font-size: 9.5px; font-style: italic; line-height: 1.4; }
          .item-note { margin-top: 2px; color: #5d544c; font-size: 9px; line-height: 1.4; }
          .ticket-notes { margin-top: 5px; padding-top: 5px; border-top: 1px dotted #d9d0c6; font-size: 9px; color: #4f4740; }
          .ticket-note + .ticket-note { margin-top: 3px; }
          .ticket-note b { margin-right: 4px; color: #8b7d70; font-size: 7.5px; text-transform: uppercase; letter-spacing: 0.08em; }
          .empty-plan {
            padding: 28px 18px;
            border: 1px dashed #cfc5ba;
            border-radius: 4px;
            color: #746960;
            text-align: center;
          }
          .empty-plan strong { display: block; margin-bottom: 4px; color: #211c18; font: 600 16px/1.2 Georgia, "Times New Roman", serif; }
          @media print { .no-print { display: none !important; } }
        </style>
      </head>
      <body>${body}</body>
    </html>`)
  win.document.close()
  win.focus()
  window.setTimeout(() => win.print(), 250)
  return true
}

export function printOrderReceipt(order, shopName = 'The Cake Atelier') {
  const body = `
    <header class="doc-header">
      <div>
        <p class="brand-mark">${escapeHtml(shopName)}</p>
        <h1>Order details</h1>
        <p class="doc-subtitle">Order receipt · ${escapeHtml(order.code)}</p>
      </div>
      <div class="doc-meta">
        <span class="doc-type">Receipt</span>
        <p>Printed ${escapeHtml(dateTime(new Date()))}</p>
      </div>
    </header>
    ${receiptBody(order)}
    <div class="doc-footer">
      <span>This is an order receipt, not a tax invoice. Keep it for pickup or delivery.</span>
      <span>${escapeHtml(order.code)}</span>
    </div>
  `
  return printDocument(`Order ${order.code}`, body)
}

export function printKitchenSheet(board, options = { days: 4 }) {
  const { shopName = 'The Cake Atelier', ...planOptions } = options ?? {}
  const plan = buildKitchenPlanData(board, planOptions)
  const cakes = plan.tickets.reduce(
    (sum, ticket) => sum + (ticket.items ?? []).reduce((n, item) => n + (item.quantity || 0), 0),
    0,
  )
  const ticketCount = plan.tickets.length

  const groups = plan.groups
    .map((group) => {
      const isToday = group.date === plan.today
      const dateLabel = formatLongDate(fromISODate(group.date))
      return `<section class="day-block">
        <div class="day-header">
          <div class="day-title">
            ${isToday ? '<span class="pill today">Today</span>' : ''}
            <span>${escapeHtml(dateLabel)}</span>
          </div>
          <div class="day-meta">${group.tickets.length} ${group.tickets.length === 1 ? 'ticket' : 'tickets'} · ${group.cakes} ${group.cakes === 1 ? 'cake' : 'cakes'}</div>
        </div>
        ${group.tickets.map(kitchenTicket).join('')}
      </section>`
    })
    .join('')

  const body = `
    <header class="doc-header">
      <div>
        <p class="brand-mark">${escapeHtml(shopName)}</p>
        <h1>Kitchen production plan</h1>
        <p class="doc-subtitle">Production handoff sheet</p>
      </div>
      <div class="doc-meta">
        <span class="doc-type">Kitchen plan</span>
        <p>Printed ${escapeHtml(dateTime(new Date()))}</p>
      </div>
    </header>
    <div class="stat-grid">
      <div class="stat">
        <span>Planning window</span>
        <strong class="value-small">${escapeHtml(formatLongDate(plan.startDate))} – ${escapeHtml(formatLongDate(plan.endDate))}</strong>
      </div>
      <div class="stat">
        <span>Tickets</span>
        <strong>${ticketCount}</strong>
      </div>
      <div class="stat">
        <span>Cakes</span>
        <strong>${cakes}</strong>
      </div>
    </div>
    ${
      groups ||
      `<div class="empty-plan">
        <strong>No cakes scheduled</strong>
        <span>No tickets fall in this planning window.</span>
      </div>`
    }
    <div class="doc-footer">
      <span>Check ingredients and allergies before starting each cake.</span>
      <span>${ticketCount} ${ticketCount === 1 ? 'ticket' : 'tickets'} · ${cakes} ${cakes === 1 ? 'cake' : 'cakes'}</span>
    </div>
  `
  return printDocument('Kitchen plan', body)
}
