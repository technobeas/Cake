import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  anonymisedCustomerFields,
  consentFlags,
  serializeAdminCustomerRow,
  summariseOrderGroups,
} from '../src/modules/customers/adminService.js'

function group(status, count, totalPaise, placedAt) {
  return {
    status,
    _count: { _all: count },
    _sum: { totalPaise },
    _max: { placedAt: new Date(placedAt) },
  }
}

test('lifetime value counts only completed orders', () => {
  const summary = summariseOrderGroups([
    group('COMPLETED', 2, 500_000, '2026-11-01T10:00:00.000Z'),
    group('COMPLETED', 1, 250_000, '2026-10-20T10:00:00.000Z'),
    group('CONFIRMED', 3, 900_000, '2026-11-10T10:00:00.000Z'),
    group('CANCELLED', 1, 300_000, '2026-09-01T10:00:00.000Z'),
  ])

  assert.equal(summary.totalOrders, 7)
  assert.equal(summary.completedOrders, 3)
  assert.equal(summary.lifetimeValuePaise, 750_000)
  assert.equal(summary.averageOrderValuePaise, 250_000)
  assert.equal(summary.lastOrderAt.toISOString(), '2026-11-10T10:00:00.000Z')
})

test('an empty order history has no lifetime value', () => {
  assert.deepEqual(summariseOrderGroups([]), {
    totalOrders: 0,
    completedOrders: 0,
    lifetimeValuePaise: 0,
    averageOrderValuePaise: 0,
    lastOrderAt: null,
  })
})

test('consent flags come from the profile snapshot', () => {
  assert.deepEqual(
    consentFlags({ marketingConsent: true, birthdayConsent: false, pushConsent: true }),
    { marketing: true, birthday: false, push: true },
  )
})

test('serializes a customer row with loyalty and pending deletion', () => {
  const profile = {
    id: 'customer-1',
    name: 'Asha Rao',
    phone: '9876500000',
    email: 'asha@example.com',
    birthday: new Date('1992-04-18T00:00:00.000Z'),
    createdAt: new Date('2026-01-02T10:00:00.000Z'),
    marketingConsent: true,
    birthdayConsent: false,
    pushConsent: false,
    deletionRequestedAt: null,
  }

  const row = serializeAdminCustomerRow(profile, {
    groups: [group('COMPLETED', 1, 320_000, '2026-10-01T10:00:00.000Z')],
    account: { balance: 120, lifetimeEarned: 220 },
    pendingDeletion: { id: 'request-1', requestedAt: new Date('2026-11-05T09:00:00.000Z') },
  })

  assert.equal(row.name, 'Asha Rao')
  assert.equal(row.birthday, '1992-04-18')
  assert.equal(row.stats.lifetimeValuePaise, 320_000)
  assert.equal(row.loyalty.balance, 120)
  assert.equal(row.loyalty.lifetimeEarned, 220)
  assert.deepEqual(row.consent, { marketing: true, birthday: false, push: false })
  assert.equal(row.pendingDeletion.id, 'request-1')
})

test('anonymised fields remove identity and consent without touching orders', () => {
  const fields = anonymisedCustomerFields('customer-9')

  assert.equal(fields.name, 'Deleted customer')
  assert.equal(fields.phone, 'deleted-customer-9')
  assert.equal(fields.email, null)
  assert.equal(fields.birthday, null)
  assert.equal(fields.referralCode, null)
  assert.equal(fields.internalNotes, null)
  assert.equal(fields.marketingConsent, false)
  assert.equal(fields.birthdayConsent, false)
  assert.equal(fields.pushConsent, false)
  assert.equal('orders' in fields, false)
})
