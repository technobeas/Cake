import QRCode from 'qrcode'
import { brand } from '../data/brand'

/**
 * A UPI intent URI contains the payee, amount and a note. Each payment gets its
 * own amount-specific QR so the customer never has to key in the value.
 */
export function buildUpiUri({ amountPaise, note, reference, upiId, payeeName }) {
  const params = new URLSearchParams({
    pa: upiId || brand.upi.id,
    pn: payeeName || brand.upi.recipient,
    am: (Number(amountPaise) / 100).toFixed(2),
    cu: 'INR',
    tn: note || `Cake Atelier payment ${reference}`,
  })
  return `upi://pay?${params.toString()}`
}

export async function generateQrDataUrl(upiUri, { size = 512 } = {}) {
  return QRCode.toDataURL(upiUri, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#321E20',
      light: '#FFFFFF',
    },
  })
}
