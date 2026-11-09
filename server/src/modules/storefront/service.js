import { prisma } from '../../db/prisma.js'
import { addDaysISO, dateToISO, isoToDate, todayISO, weekdayISO } from '../../lib/dates.js'

export function serializePublicShop(shop) {
  return {
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    currency: shop.currency,
    timezone: shop.timezone,
    contact: {
      phone: shop.phone,
      email: shop.email,
    },
    logoUrl: shop.logoUrl,
    checkout: {
      advancePercent: shop.advancePercent,
      minAdvancePaise: shop.minAdvancePaise,
      allowFullPayment: shop.allowFullPayment,
      paymentProofRequired: shop.paymentProofRequired,
      preparationLeadDays: shop.preparationLeadDays,
      maxAdvanceDays: shop.maxAdvanceDays,
    },
    payment: {
      upiId: shop.upiId,
      upiName: shop.upiName,
    },
  }
}

export async function getPickupDays(shop, limit = 10) {
  const today = todayISO(shop.timezone)
  const startISO = addDaysISO(today, shop.preparationLeadDays)
  const endISO = addDaysISO(today, shop.maxAdvanceDays)

  const windows = await prisma.pickupWindow.findMany({
    where: { shopId: shop.id, isActive: true },
    orderBy: { position: 'asc' },
  })

  const reservations = await prisma.pickupReservation.findMany({
    where: {
      shopId: shop.id,
      pickupDate: { gte: isoToDate(startISO), lte: isoToDate(endISO) },
      status: { in: ['RESERVED', 'CONFIRMED'] },
    },
    select: { pickupDate: true, windowId: true },
  })

  const counts = new Map()
  for (const reservation of reservations) {
    const key = `${dateToISO(reservation.pickupDate)}:${reservation.windowId}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const days = []
  for (let offset = shop.preparationLeadDays; offset <= shop.maxAdvanceDays; offset += 1) {
    if (days.length >= limit) break
    const iso = addDaysISO(today, offset)
    if (!iso || iso > endISO) break
    if (weekdayISO(iso) === 1) continue

    const slots = windows.map((window) => {
      const reserved = counts.get(`${iso}:${window.id}`) ?? 0
      const left = Math.max(0, window.capacity - reserved)
      return {
        id: window.id,
        label: window.label,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        capacity: window.capacity,
        reserved,
        left,
        available: left > 0,
      }
    })

    days.push({ date: iso, slots })
  }

  return days
}
