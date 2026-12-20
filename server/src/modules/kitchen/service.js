import { addDaysISO, dateToISO } from '../../lib/dates.js'

export const KITCHEN_STATUS_FLOW = ['QUEUED', 'PREPARING', 'DECORATING', 'QUALITY_CHECK', 'READY']

export const KITCHEN_STATUS_META = {
  QUEUED: { label: 'In queue', tone: 'neutral' },
  PREPARING: { label: 'Preparing', tone: 'info' },
  DECORATING: { label: 'Decorating', tone: 'warning' },
  QUALITY_CHECK: { label: 'Quality check', tone: 'champagne' },
  READY: { label: 'Ready', tone: 'success' },
}

export const KITCHEN_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT']

export const KITCHEN_PRIORITY_META = {
  LOW: { label: 'Low', rank: 0 },
  NORMAL: { label: 'Normal', rank: 1 },
  HIGH: { label: 'High', rank: 2 },
  URGENT: { label: 'Urgent', rank: 3 },
}

export const ACTIVE_KITCHEN_ORDER_STATUSES = ['CONFIRMED', 'PREPARING', 'READY']

function statusRank(status) {
  return KITCHEN_STATUS_FLOW.indexOf(status)
}

export function canAdvanceKitchenStatus(current, next) {
  const currentRank = statusRank(current)
  const nextRank = statusRank(next)
  return currentRank >= 0 && nextRank > currentRank
}

export function orderStatusForKitchenStatus(status) {
  if (status === 'READY') return 'READY'
  if (['PREPARING', 'DECORATING', 'QUALITY_CHECK'].includes(status)) return 'PREPARING'
  return null
}

export function kitchenPriorityRank(priority) {
  return KITCHEN_PRIORITY_META[priority]?.rank ?? KITCHEN_PRIORITY_META.NORMAL.rank
}

export function parseWindowMinutes(label) {
  const times = [...String(label ?? '').matchAll(/(\d{1,2}):(\d{2})\s*(am|pm)?/gi)]
  if (times.length === 0) return { startMinute: null, endMinute: null }

  const toMinutes = ([, hourValue, minuteValue, meridiem]) => {
    let hour = Number(hourValue)
    if (meridiem?.toLowerCase() === 'pm' && hour < 12) hour += 12
    if (meridiem?.toLowerCase() === 'am' && hour === 12) hour = 0
    return hour * 60 + Number(minuteValue)
  }

  return {
    startMinute: toMinutes(times[0]),
    endMinute: times[1] ? toMinutes(times[1]) : null,
  }
}

export function kitchenServiceDate(order) {
  return dateToISO(order.pickupDate ?? order.deliveryDate)
}

export function kitchenServiceWindow(order) {
  if (order.fulfilment === 'DELIVERY') {
    const parsed = parseWindowMinutes(order.deliveryWindow)
    return {
      label: order.deliveryWindow || order.deliveryEta || 'Delivery window not set',
      startMinute: parsed.startMinute,
      endMinute: parsed.endMinute,
      deadline:
        parsed.endMinute == null
          ? order.deliveryEta || null
          : `${String(Math.floor(parsed.endMinute / 60)).padStart(2, '0')}:${String(parsed.endMinute % 60).padStart(2, '0')}`,
    }
  }

  return {
    label: order.pickupWindow?.label || 'Pickup window not set',
    startMinute: order.pickupWindow?.startMinute ?? null,
    endMinute: order.pickupWindow?.endMinute ?? null,
    deadline:
      order.pickupWindow?.endMinute == null
        ? null
        : `${String(Math.floor(order.pickupWindow.endMinute / 60)).padStart(2, '0')}:${String(order.pickupWindow.endMinute % 60).padStart(2, '0')}`,
  }
}

function deliveryDestination(address) {
  if (!address || typeof address !== 'object') return null
  return [
    address.line1,
    address.line2,
    address.landmark,
    address.area,
    address.city,
    address.pincode,
  ]
    .filter(Boolean)
    .join(', ')
}

export function serializeKitchenOrder(order) {
  const window = kitchenServiceWindow(order)
  return {
    id: order.id,
    code: order.code,
    status: order.status,
    kitchenStatus: order.kitchenStatus,
    priority: order.kitchenPriority,
    ingredientsChecked: order.ingredientsChecked,
    placedAt: order.placedAt,
    customer: {
      name: order.customerName,
      phone: order.customerPhone,
    },
    fulfilment: order.fulfilment,
    serviceDate: kitchenServiceDate(order),
    serviceWindow: window,
    destination:
      order.fulfilment === 'DELIVERY' ? deliveryDestination(order.deliveryAddress) : null,
    notes: order.notes,
    serviceInstructions:
      order.fulfilment === 'DELIVERY'
        ? order.deliveryAddress?.instructions ?? null
        : order.pickupInstructions,
    items: (order.items ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      imageUrl: item.imageUrl,
      options: (item.optionsSnapshot ?? []).map((option) => ({
        name: option.optionName,
        values: (option.values ?? []).map((value) => value.label).filter(Boolean),
      })),
      message: item.message,
      notes: item.notes,
    })),
    kitchen: {
      startedAt: order.kitchenStartedAt,
      decoratingStartedAt: order.decoratingStartedAt,
      qualityCheckedAt: order.qualityCheckedAt,
      readyAt: order.kitchenReadyAt,
    },
  }
}

function bucketForDate(iso, today) {
  if (!iso) return 'upcoming'
  if (iso < today) return 'overdue'
  if (iso === today) return 'today'
  if (iso === addDaysISO(today, 1)) return 'tomorrow'
  return 'upcoming'
}

function sortTickets(a, b) {
  const priority = kitchenPriorityRank(b.priority) - kitchenPriorityRank(a.priority)
  if (priority !== 0) return priority
  const date = String(a.serviceDate || '').localeCompare(String(b.serviceDate || ''))
  if (date !== 0) return date
  const start = (a.serviceWindow.startMinute ?? 1_440) - (b.serviceWindow.startMinute ?? 1_440)
  if (start !== 0) return start
  return String(a.code).localeCompare(String(b.code))
}

export function buildKitchenBoard(orders, today, ingredientReadiness = null) {
  const tickets = orders.map((order) => ({
    ...serializeKitchenOrder(order),
    ingredients: ingredientReadiness?.get(order.id) ?? null,
  }))
  const buckets = { overdue: [], today: [], tomorrow: [], upcoming: [] }

  for (const ticket of tickets) {
    buckets[bucketForDate(ticket.serviceDate, today)].push(ticket)
  }
  for (const list of Object.values(buckets)) list.sort(sortTickets)

  const all = Object.values(buckets).flat().sort(sortTickets)
  const groups = [
    { key: 'overdue', label: 'Past due', date: null, orders: buckets.overdue },
    { key: 'today', label: 'Today', date: today, orders: buckets.today },
    {
      key: 'tomorrow',
      label: 'Tomorrow',
      date: addDaysISO(today, 1),
      orders: buckets.tomorrow,
    },
    { key: 'upcoming', label: 'Upcoming', date: null, orders: buckets.upcoming },
  ].filter((group) => group.orders.length > 0)

  return {
    today,
    orders: all,
    groups,
    summary: {
      total: all.length,
      today: buckets.today.length,
      tomorrow: buckets.tomorrow.length,
      upcoming: buckets.upcoming.length,
      overdue: buckets.overdue.length,
      ready: all.filter((ticket) => ticket.kitchenStatus === 'READY').length,
      inProgress: all.filter((ticket) =>
        ['PREPARING', 'DECORATING', 'QUALITY_CHECK'].includes(ticket.kitchenStatus),
      ).length,
      ingredientsPending: all.filter((ticket) => !ticket.ingredientsChecked).length,
      ingredientShortages: all.filter((ticket) => ticket.ingredients?.status === 'SHORT').length,
      recipesMissing: all.filter((ticket) => ticket.ingredients?.status === 'NO_RECIPE').length,
    },
  }
}
