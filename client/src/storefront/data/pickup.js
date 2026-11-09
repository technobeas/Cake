import { addDays, startOfDay, toISODate } from '../../design-system/utilities/dates'
import { brand } from './brand'

export const PICKUP_WINDOWS = [
  { id: 'morning', label: '10:00 – 12:00', capacity: 4 },
  { id: 'afternoon', label: '12:00 – 14:00', capacity: 5 },
  { id: 'evening', label: '16:00 – 18:00', capacity: 3 },
]

const CLOSED_WEEKDAY = 1 // Monday

/**
 * Produces bookable pickup days from the preparation lead time onward.
 * Availability is deterministic so the prototype behaves consistently between
 * renders; a production build would reserve slots transactionally on the server.
 */
export function getPickupDays({
  from = new Date(),
  count = 12,
  leadDays = brand.checkout.preparationLeadDays,
} = {}) {
  const start = startOfDay(from)
  const days = []
  let offset = leadDays

  while (days.length < count && offset <= leadDays + 45) {
    const date = addDays(start, offset)
    if (date.getDay() !== CLOSED_WEEKDAY) {
      const seed = date.getDate() + (date.getMonth() + 1) * 7
      const slots = PICKUP_WINDOWS.map((slot, index) => {
        const raw = (seed + index * 3) % (slot.capacity + 2)
        const left = Math.max(0, Math.min(slot.capacity, raw))
        return { ...slot, left }
      })
      if (slots.every((slot) => slot.left === 0)) slots[0].left = 2

      days.push({
        iso: toISODate(date),
        date,
        closed: false,
        slots,
      })
    }
    offset += 1
  }

  return days
}

export function findPickupDay(days, iso) {
  return days.find((day) => day.iso === iso) ?? null
}

export function findPickupSlot(day, slotId) {
  return day?.slots.find((slot) => slot.id === slotId) ?? null
}

export function getPickupWindow(slotId) {
  return PICKUP_WINDOWS.find((slot) => slot.id === slotId) ?? null
}
