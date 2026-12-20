/**
 * wa.me needs an international number with no punctuation. The studio may save
 * a local 10-digit number or a +91 number, so normalise both forms.
 */
export function whatsappNumber(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `91${digits}`
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`
  if (digits.length === 12 && digits.startsWith('91')) return digits
  return digits
}

export function whatsappHref(value, text) {
  const number = whatsappNumber(value)
  if (!number) return null
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
