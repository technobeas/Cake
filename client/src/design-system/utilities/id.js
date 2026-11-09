function code(digits = 4) {
  return String(Math.floor(Math.random() * 10 ** digits)).padStart(digits, '0')
}

function monthStamp(date = new Date()) {
  return `${String(date.getFullYear()).slice(-2)}${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function makeOrderCode() {
  return `ATL-${monthStamp()}-${code(4)}`
}

export function makeRequestCode() {
  return `REQ-${monthStamp()}-${code(4)}`
}

export function makePaymentRef() {
  return `PAY-${Date.now().toString(36).toUpperCase()}-${code(3)}`
}

export function makeId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${code(4)}`
}
