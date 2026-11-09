export const coupons = [
  {
    code: 'BIRTHDAY15',
    label: 'Birthday treat',
    type: 'percent',
    value: 15,
    minOrder: 50000,
    maxDiscount: 20000,
    description: '15% off, up to ₹200, on orders over ₹500.',
  },
  {
    code: 'SWEET10',
    label: 'A little sweetness',
    type: 'percent',
    value: 10,
    minOrder: 0,
    maxDiscount: 15000,
    description: '10% off, up to ₹150.',
  },
  {
    code: 'ATELIER200',
    label: 'Atelier welcome',
    type: 'fixed',
    value: 20000,
    minOrder: 150000,
    maxDiscount: null,
    description: '₹200 off orders over ₹1,500.',
  },
]

export function findCoupon(code) {
  return coupons.find((coupon) => coupon.code === String(code ?? '').trim().toUpperCase()) ?? null
}
