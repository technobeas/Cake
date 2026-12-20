const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const inrFormatterWithPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * All monetary values are stored as integer paise (1/100 INR) so totals never
 * drift through floating-point arithmetic. Display helpers convert at the edge.
 */
export function formatINR(paise, { decimals = false } = {}) {
  const value = Number(paise || 0) / 100
  return decimals ? inrFormatterWithPaise.format(value) : inrFormatter.format(Math.round(value))
}

/** Keeps paise visible only when the amount is not a whole rupee. */
export function formatINRPrecise(paise) {
  const value = Number(paise || 0)
  return formatINR(value, { decimals: value % 100 !== 0 })
}

export function rupeesToPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

export function paiseToRupees(paise) {
  return Number(paise || 0) / 100
}

export function percentOf(paise, percent) {
  return Math.round((paise * percent) / 100)
}
