import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PREFERENCES,
  TRANSACTIONAL_TYPES,
  MARKETING_TYPES,
  notificationMeta,
  orderNotificationCopy,
  orderStatusNotification,
  pushPreferenceForType,
  requiredConsentForType,
} from '../src/modules/notifications/templates.js'
import { isSafePushEndpoint } from '../src/modules/notifications/push.js'
import { serializeNotification, serializePreferences } from '../src/modules/notifications/service.js'

test('order statuses map to the customer-facing notification types', () => {
  assert.equal(orderStatusNotification('CONFIRMED', 'PICKUP'), 'ORDER_CONFIRMED')
  assert.equal(orderStatusNotification('PREPARING', 'PICKUP'), 'PREPARATION_STARTED')
  assert.equal(orderStatusNotification('READY', 'PICKUP'), 'READY_FOR_PICKUP')
  assert.equal(orderStatusNotification('READY', 'DELIVERY'), 'DELIVERY_UPDATE')
  assert.equal(orderStatusNotification('COMPLETED', 'PICKUP'), 'ORDER_COMPLETED')
  assert.equal(orderStatusNotification('CANCELLED', 'DELIVERY'), 'ORDER_CANCELLED')
  assert.equal(orderStatusNotification('PAYMENT_REVIEW', 'PICKUP'), null)
})

test('transactional and marketing types keep separate preferences and consent', () => {
  for (const type of TRANSACTIONAL_TYPES) {
    const meta = notificationMeta(type)
    assert.equal(meta.category, 'TRANSACTIONAL', type)
    assert.equal(requiredConsentForType(type), null, type)
    assert.ok(meta.preference, type)
    assert.equal(pushPreferenceForType(type), 'pushTransactional', type)
  }

  for (const type of MARKETING_TYPES) {
    const meta = notificationMeta(type)
    assert.equal(meta.category, 'MARKETING', type)
    assert.ok(['MARKETING', 'BIRTHDAY'].includes(requiredConsentForType(type)), type)
    assert.equal(pushPreferenceForType(type), 'pushMarketing', type)
  }

  assert.equal(notificationMeta('SPECIAL_OFFER').preference, 'offers')
  assert.equal(notificationMeta('NEW_PRODUCT').preference, 'bakeryUpdates')
  assert.equal(notificationMeta('BIRTHDAY_OFFER').preference, 'birthdayOffers')
  assert.equal(notificationMeta('BIRTHDAY_OFFER').consent, 'BIRTHDAY')
})

test('order copy uses the order code, amount-free language and a tracking link', () => {
  const order = {
    code: 'ATL-2611-000001',
    fulfilment: 'PICKUP',
    pickupWindow: { label: '10:00 – 12:00' },
  }
  const received = orderNotificationCopy('ORDER_RECEIVED', order)
  assert.match(received.title, /Order received/)
  assert.match(received.body, /ATL-2611-000001/)
  assert.equal(received.link, '/order/ATL-2611-000001')

  const ready = orderNotificationCopy('READY_FOR_PICKUP', order)
  assert.match(ready.body, /10:00 – 12:00/)

  const delivery = orderNotificationCopy('DELIVERY_UPDATE', {
    code: 'ATL-2611-000002',
    deliveryWindow: '4:00 – 6:00 pm',
  })
  assert.match(delivery.body, /4:00 – 6:00 pm/)
})

test('preference serialization applies defaults and exposes push configuration', () => {
  const preferences = serializePreferences(null)
  for (const key of Object.keys(DEFAULT_PREFERENCES)) {
    assert.equal(preferences[key], DEFAULT_PREFERENCES[key], key)
  }
  assert.equal(typeof preferences.pushConfigured, 'boolean')

  const saved = serializePreferences({
    ...DEFAULT_PREFERENCES,
    offers: false,
    pushEnabled: true,
    pushMarketing: true,
  })
  assert.equal(saved.offers, false)
  assert.equal(saved.pushEnabled, true)
  assert.equal(saved.pushMarketing, true)
  assert.equal(saved.orderUpdates, true)
})

test('push endpoints reject non-https and private hosts', () => {
  assert.equal(isSafePushEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true)
  assert.equal(isSafePushEndpoint('https://push.example.test/endpoint'), true)
  assert.equal(isSafePushEndpoint('http://push.example.test/endpoint'), false)
  assert.equal(isSafePushEndpoint('https://localhost/push'), false)
  assert.equal(isSafePushEndpoint('https://127.0.0.1/push'), false)
  assert.equal(isSafePushEndpoint('https://10.0.0.12/push'), false)
  assert.equal(isSafePushEndpoint('https://192.168.1.20/push'), false)
  assert.equal(isSafePushEndpoint('https://172.20.0.1/push'), false)
  assert.equal(isSafePushEndpoint('https://[::1]/push'), false)
  assert.equal(isSafePushEndpoint('https://[fd00::1]/push'), false)
  assert.equal(isSafePushEndpoint('not-a-url'), false)
})

test('notification rows serialize read state from the read timestamp', () => {
  const base = {
    id: 'notification-1',
    type: 'LOW_STOCK',
    category: 'ADMIN',
    audience: 'ADMIN',
    title: 'Cocoa powder is running low',
    body: '1 kg left.',
    link: '/admin/inventory',
    readAt: null,
    createdAt: new Date('2026-11-13T00:00:00.000Z'),
  }
  const unread = serializeNotification(base)
  assert.equal(unread.isRead, false)
  assert.equal(unread.readAt, null)

  const read = serializeNotification({ ...base, readAt: new Date('2026-11-13T01:00:00.000Z') })
  assert.equal(read.isRead, true)
  assert.ok(read.readAt instanceof Date)
})
