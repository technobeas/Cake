import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildKitchenBoard,
  canAdvanceKitchenStatus,
  orderStatusForKitchenStatus,
  parseWindowMinutes,
  serializeKitchenOrder,
} from '../src/modules/kitchen/service.js'

function ticket(code, date, overrides = {}) {
  return {
    id: code,
    code,
    status: 'CONFIRMED',
    kitchenStatus: 'QUEUED',
    kitchenPriority: 'NORMAL',
    ingredientsChecked: false,
    placedAt: new Date('2026-11-09T08:00:00.000Z'),
    customerName: 'Asha Rao',
    customerPhone: '9876500000',
    fulfilment: 'PICKUP',
    pickupDate: new Date(`${date}T00:00:00.000Z`),
    pickupWindow: { id: 'window-1', label: '10:00 – 12:00', startMinute: 600, endMinute: 720 },
    pickupInstructions: 'Ring the studio bell twice.',
    deliveryDate: null,
    deliveryWindow: null,
    deliveryAddress: null,
    deliveryEta: null,
    notes: null,
    items: [],
    ...overrides,
  }
}

test('kitchen statuses only move forward', () => {
  assert.equal(canAdvanceKitchenStatus('QUEUED', 'PREPARING'), true)
  assert.equal(canAdvanceKitchenStatus('PREPARING', 'READY'), true)
  assert.equal(canAdvanceKitchenStatus('DECORATING', 'PREPARING'), false)
  assert.equal(canAdvanceKitchenStatus('READY', 'READY'), false)
})

test('maps kitchen steps onto customer order statuses', () => {
  assert.equal(orderStatusForKitchenStatus('QUEUED'), null)
  assert.equal(orderStatusForKitchenStatus('PREPARING'), 'PREPARING')
  assert.equal(orderStatusForKitchenStatus('DECORATING'), 'PREPARING')
  assert.equal(orderStatusForKitchenStatus('QUALITY_CHECK'), 'PREPARING')
  assert.equal(orderStatusForKitchenStatus('READY'), 'READY')
})

test('parses pickup window start and deadline', () => {
  assert.deepEqual(parseWindowMinutes('10:00 – 12:00'), {
    startMinute: 600,
    endMinute: 720,
  })
  assert.deepEqual(parseWindowMinutes('4:30 pm – 6:00 pm'), {
    startMinute: 990,
    endMinute: 1080,
  })
})

test('serializes the cake, options, messages and handoff notes', () => {
  const order = ticket('ATL-2611-100001', '2026-11-10', {
    kitchenStatus: 'PREPARING',
    kitchenPriority: 'HIGH',
    items: [
      {
        id: 'item-1',
        name: 'Vanilla Bean Celebration Cake',
        quantity: 1,
        imageUrl: null,
        optionsSnapshot: [
          { optionName: 'Size', values: [{ label: '1 kg' }] },
          { optionName: 'Egg preference', values: [{ label: 'Eggless' }] },
        ],
        message: 'Happy anniversary',
        notes: 'Fresh flowers on top.',
      },
    ],
  })

  const serialized = serializeKitchenOrder(order)
  assert.equal(serialized.serviceDate, '2026-11-10')
  assert.equal(serialized.serviceWindow.deadline, '12:00')
  assert.equal(serialized.items[0].options[0].values[0], '1 kg')
  assert.equal(serialized.items[0].message, 'Happy anniversary')
  assert.equal(serialized.serviceInstructions, 'Ring the studio bell twice.')
})

test('groups production by day and sorts urgent tickets first', () => {
  const board = buildKitchenBoard(
    [
      ticket('TODAY-NORMAL', '2026-11-10', { kitchenPriority: 'NORMAL' }),
      ticket('TODAY-URGENT', '2026-11-10', {
        kitchenPriority: 'URGENT',
        kitchenStatus: 'PREPARING',
      }),
      ticket('TOMORROW', '2026-11-11'),
      ticket('UPCOMING', '2026-11-13'),
      ticket('OVERDUE', '2026-11-09'),
      ticket('READY', '2026-11-10', {
        kitchenStatus: 'READY',
        ingredientsChecked: true,
      }),
    ],
    '2026-11-10',
  )

  assert.deepEqual(
    board.groups.map((group) => group.key),
    ['overdue', 'today', 'tomorrow', 'upcoming'],
  )
  assert.deepEqual(
    board.groups.find((group) => group.key === 'today').orders.map((order) => order.code),
    ['TODAY-URGENT', 'READY', 'TODAY-NORMAL'],
  )
  assert.deepEqual(board.summary, {
    total: 6,
    today: 3,
    tomorrow: 1,
    upcoming: 1,
    overdue: 1,
    ready: 1,
    inProgress: 1,
    ingredientsPending: 5,
    ingredientShortages: 0,
    recipesMissing: 0,
  })
})
