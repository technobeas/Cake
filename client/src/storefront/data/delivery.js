/**
 * PIN-code delivery rules. Delivery is intentionally limited to a small radius
 * around the studio so cakes arrive in the condition they left in.
 */
export const DELIVERY_ZONES = [
  {
    pincode: '411001',
    area: 'Koregaon Park, Camp',
    fee: 4000,
    minOrder: 30000,
    freeAbove: 150000,
    eta: 'Within your selected 2-hour window',
  },
  {
    pincode: '411002',
    area: 'Deccan, Shivajinagar',
    fee: 5000,
    minOrder: 40000,
    freeAbove: 180000,
    eta: 'Within your selected 2-hour window',
  },
  {
    pincode: '411004',
    area: 'Model Colony, FC Road',
    fee: 5000,
    minOrder: 40000,
    freeAbove: 180000,
    eta: 'Within your selected 2-hour window',
  },
  {
    pincode: '411014',
    area: 'Viman Nagar, Kharadi',
    fee: 7000,
    minOrder: 50000,
    freeAbove: 200000,
    eta: 'Within your selected 2-hour window',
  },
  {
    pincode: '411038',
    area: 'Kothrud, Karve Nagar',
    fee: 7000,
    minOrder: 50000,
    freeAbove: 200000,
    eta: 'Within your selected 2-hour window',
  },
  {
    pincode: '411045',
    area: 'Baner, Aundh',
    fee: 8000,
    minOrder: 60000,
    freeAbove: 220000,
    eta: 'Within your selected 2-hour window',
  },
]

export function checkDelivery(pincode) {
  const normalized = String(pincode ?? '').trim()

  if (!/^\d{6}$/.test(normalized)) {
    return {
      status: 'invalid',
      message: 'Enter a valid 6-digit PIN code.',
    }
  }

  const zone = DELIVERY_ZONES.find((candidate) => candidate.pincode === normalized)

  if (!zone) {
    return {
      status: 'unavailable',
      message: `We don’t deliver to ${normalized} yet. Pickup from our Koregaon Park studio is always available.`,
    }
  }

  return {
    status: 'available',
    zone,
    message: `We deliver to ${zone.area}.`,
  }
}

export function calculateDeliveryFee(zone, subtotal) {
  if (!zone) return 0
  if (zone.freeAbove && subtotal >= zone.freeAbove) return 0
  return zone.fee
}
