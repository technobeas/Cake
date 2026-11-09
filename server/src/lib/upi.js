export function buildUpiUri({ upiId, payeeName, amountPaise, note, reference }) {
  if (!upiId) return null
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName || 'Cake Atelier',
    am: (amountPaise / 100).toFixed(2),
    cu: 'INR',
  })
  if (note) params.set('tn', String(note).slice(0, 80))
  if (reference) params.set('tr', reference)
  return `upi://pay?${params.toString()}`
}
