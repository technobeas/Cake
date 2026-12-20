export const UNIT_META = {
  G: { label: 'g', displayUnit: 'kg', displayLabel: 'kg', factor: 1000, costLabel: 'per kg' },
  ML: { label: 'ml', displayUnit: 'L', displayLabel: 'L', factor: 1000, costLabel: 'per litre' },
  PIECE: {
    label: 'piece',
    displayUnit: 'piece',
    displayLabel: 'piece',
    factor: 1,
    costLabel: 'per piece',
  },
}

export const UNIT_OPTIONS = [
  { value: 'G', label: 'Weight (kg)' },
  { value: 'ML', label: 'Volume (litre)' },
  { value: 'PIECE', label: 'Count (pieces)' },
]

export const MOVEMENT_TYPES = [
  { value: 'PURCHASE', label: 'Purchase' },
  { value: 'CONSUMPTION', label: 'Consumption' },
  { value: 'WASTAGE', label: 'Wastage' },
  { value: 'ADJUSTMENT', label: 'Adjustment' },
]

export function unitInfo(unit) {
  return UNIT_META[unit] ?? UNIT_META.G
}

export function toBase(unit, value) {
  return Math.round(Number(value || 0) * unitInfo(unit).factor)
}

export function toDisplay(unit, base) {
  return Number((Number(base || 0) / unitInfo(unit).factor).toFixed(3))
}

export function trimNumber(value) {
  const number = Number(value || 0)
  return Number.isInteger(number) ? String(number) : String(Number(number.toFixed(3)))
}

export function formatQuantity(unit, displayValue) {
  const meta = unitInfo(unit)
  return `${trimNumber(displayValue)} ${meta.displayLabel}`
}

// Both the rate and the quantity are in display units (kg, L or pieces),
// so the line cost is a straight multiplication.
export function lineCostPaise(ratePaise, quantity) {
  return Math.round(Number(ratePaise || 0) * Number(quantity || 0))
}

export function todayISO() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60 * 1000)
  return local.toISOString().slice(0, 10)
}

export function monthStartISO() {
  return `${todayISO().slice(0, 7)}-01`
}

export function isPastISO(iso) {
  return Boolean(iso) && iso < todayISO()
}
