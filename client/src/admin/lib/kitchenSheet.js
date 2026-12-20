import { addDays, formatLongDate, fromISODate, toISODate } from '../../design-system/utilities/dates'

const PRIORITY_ORDER = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 }
const STATUS_LABEL = {
  QUEUED: 'In queue',
  PREPARING: 'Preparing',
  DECORATING: 'Decorating',
  QUALITY_CHECK: 'Quality check',
  READY: 'Ready',
}

function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`
}

function rule(char = '=', length = 72) {
  return char.repeat(length)
}

function windowLine(ticket) {
  const window = ticket.serviceWindow ?? {}
  const label = window.label || 'Window not set'
  const deadline = window.deadline ? ` · ready by ${window.deadline}` : ''
  return `${label}${deadline}`
}

function itemLines(item) {
  const lines = [`   - ${item.quantity} × ${item.name}`]
  const options = (item.options ?? [])
    .map((option) => `${option.name}: ${(option.values ?? []).join(', ')}`)
    .filter((text) => !text.endsWith(': '))
  if (options.length > 0) lines.push(`     Build: ${options.join(' | ')}`)
  if (item.message) lines.push(`     Message: “${item.message}”`)
  if (item.notes) lines.push(`     Notes: ${item.notes}`)
  return lines
}

/**
 * The shared data for both the kitchen download and the printed production plan:
 * today plus the next days, ordered by service date, priority and window.
 */
export function buildKitchenPlanData(board, { days = 4 } = {}) {
  const today = board?.today ?? toISODate(new Date())
  const startDate = fromISODate(today)
  const span = Math.max(1, Number(days) || 1)
  const dateISO = (offset) => toISODate(addDays(startDate, offset))
  const dates = new Set(Array.from({ length: span }, (_, index) => dateISO(index)))
  const tickets = (board?.orders ?? [])
    .filter((ticket) => dates.has(ticket.serviceDate))
    .sort((a, b) => {
      const date = String(a.serviceDate).localeCompare(String(b.serviceDate))
      if (date !== 0) return date
      const priority = (PRIORITY_ORDER[a.priority] ?? 2) - (PRIORITY_ORDER[b.priority] ?? 2)
      if (priority !== 0) return priority
      return (a.serviceWindow?.startMinute ?? 1440) - (b.serviceWindow?.startMinute ?? 1440)
    })

  const groups = []
  for (const ticket of tickets) {
    let group = groups.find((entry) => entry.date === ticket.serviceDate)
    if (!group) {
      group = {
        date: ticket.serviceDate,
        tickets: [],
        cakes: 0,
      }
      groups.push(group)
    }
    group.tickets.push(ticket)
    group.cakes += (ticket.items ?? []).reduce((sum, item) => sum + (item.quantity || 0), 0)
  }

  return {
    today,
    startDate,
    endDate: addDays(startDate, span - 1),
    days: span,
    tickets,
    groups,
  }
}

/**
 * A printable handoff sheet for the kitchen: today plus the next three days,
 * ordered by service date, priority and window, with everything needed to trim,
 * fill and decorate each cake.
 */
export function buildKitchenSheet(board, options = {}) {
  const plan = buildKitchenPlanData(board, options)
  const { today, startDate, endDate, tickets, groups } = plan

  const lines = [
    rule(),
    `KITCHEN PLAN  ·  ${formatLongDate(startDate)} → ${formatLongDate(endDate)}`,
    `Generated ${new Date().toLocaleString('en-IN')} · ${countLabel(tickets.length, 'ticket', 'tickets')}`,
    rule(),
    '',
  ]

  if (tickets.length === 0) {
    lines.push('No cakes are scheduled in this window.', '')
    return lines.join('\n')
  }

  for (const { date, tickets: dayTickets, cakes } of groups) {
    lines.push(rule('-'))
    lines.push(`${date === today ? 'TODAY · ' : ''}${formatLongDate(fromISODate(date))}`)
    lines.push(`${countLabel(dayTickets.length, 'ticket', 'tickets')} · ${countLabel(cakes, 'cake', 'cakes')}`)
    lines.push(rule('-'))

    for (const ticket of dayTickets) {
      const ingredients = ticket.ingredients
      const prep =
        ingredients?.status === 'SHORT'
          ? 'SHORT ON STOCK'
          : ingredients?.status === 'NO_RECIPE'
            ? 'Recipe not set'
            : ticket.ingredientsChecked
              ? 'Checked'
              : 'Not checked'
      lines.push('')
      lines.push(
        `[${ticket.priority}] ${ticket.code} · ${ticket.fulfilment === 'DELIVERY' ? 'DELIVERY' : 'PICKUP'} · ${windowLine(ticket)}`,
      )
      lines.push(
        `  Status: ${STATUS_LABEL[ticket.kitchenStatus] ?? ticket.kitchenStatus} · Ingredients: ${prep}`,
      )
      lines.push(`  Customer: ${ticket.customer?.name ?? '—'} · ${ticket.customer?.phone ?? '—'}`)
      if (ticket.destination) lines.push(`  Deliver to: ${ticket.destination}`)
      for (const item of ticket.items ?? []) lines.push(...itemLines(item))
      if (ticket.serviceInstructions) lines.push(`  Handoff: ${ticket.serviceInstructions}`)
      if (ticket.notes) lines.push(`  Order notes: ${ticket.notes}`)
    }
    lines.push('')
  }

  lines.push(rule())
  lines.push('End of kitchen plan')
  return lines.join('\n')
}

export function downloadKitchenSheet(board, options) {
  const text = buildKitchenSheet(board, options)
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `kitchen-plan-${board?.today ?? toISODate(new Date())}.txt`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
