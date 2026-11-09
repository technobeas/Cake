import { randomInt } from 'node:crypto'

function monthStamp(date = new Date()) {
  return `${String(date.getUTCFullYear()).slice(-2)}${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function randomDigits(length) {
  return String(randomInt(10 ** (length - 1), 10 ** length))
}

export function makeOrderCode() {
  return `ATL-${monthStamp()}-${randomDigits(6)}`
}

export function makeRequestCode() {
  return `REQ-${monthStamp()}-${randomDigits(6)}`
}

export function makePaymentReference() {
  return `PAY-${Date.now().toString(36).toUpperCase()}-${randomDigits(4)}`
}

export function makeShopSlug(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}
