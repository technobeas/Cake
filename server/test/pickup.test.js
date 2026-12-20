import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ACTIVE_RESERVATION_STATUSES,
  DEFAULT_HOLD_MINUTES,
  assertPickupCapacity,
  calendarRange,
  eachDateISO,
  effectiveCapacity,
  holdPickupForProof,
  isWindowOpenOn,
  pickupHoldMinutes,
  pickupStatusGroup,
  reservationExpiry,
  serializePickupWindow,
} from '../src/modules/pickup/service.js'

const BASE_SHOP = {
  id: 'shop-1',
  timezone: 'Asia/Kolkata',
  preparationLeadDays: 2,
  maxAdvanceDays: 30,
  workingDays: [0, 2, 3, 4, 5, 6],
  pickupHoldMinutes: 45,
  pickupDailyCapacity: null,
}

const MORNING = {
  id: 'window-morning',
  shopId: 'shop-1',
  label: 'Morning',
  startMinute: 600,
  endMinute: 720,
  capacity: 4,
  isActive: true,
  position: 1,
}

function fakeClient({ window = MORNING, override = null, slotCount = 0, dayCount = 0 } = {}) {
  return {
    pickupReservation: {
      async updateMany() {
        return { count: 0 }
      },
      async count({ where }) {
        if (where.windowId) return slotCount
        return dayCount
      },
    },
    pickupWindow: {
      async findFirst() {
        return window
      },
    },
    pickupSlotOverride: {
      async findUnique() {
        return override
      },
    },
  }
}

test('unpaid holds default to 30 minutes and clamp to the allowed range', () => {
  assert.equal(pickupHoldMinutes({}), DEFAULT_HOLD_MINUTES)
  assert.equal(pickupHoldMinutes({ pickupHoldMinutes: 5 }), 5)
  assert.equal(pickupHoldMinutes({ pickupHoldMinutes: 1440 }), 1440)
  assert.equal(pickupHoldMinutes({ pickupHoldMinutes: 0 }), 5)
  assert.equal(pickupHoldMinutes({ pickupHoldMinutes: 5000 }), 1440)
})

test('a hold expiry is exactly the policy window from now', () => {
  const now = new Date('2026-11-13T10:00:00.000Z')
  const expiry = reservationExpiry({ pickupHoldMinutes: 45 }, now)
  assert.equal(expiry.toISOString(), '2026-11-13T10:45:00.000Z')
})

test('a date override can change capacity and close a slot', () => {
  assert.equal(effectiveCapacity(MORNING), 4)
  assert.equal(effectiveCapacity(MORNING, { capacity: 2 }), 2)
  assert.equal(effectiveCapacity(MORNING, { capacity: null }), 4)
  assert.equal(isWindowOpenOn(MORNING), true)
  assert.equal(isWindowOpenOn(MORNING, { isActive: false }), false)
  assert.equal(isWindowOpenOn({ ...MORNING, isActive: false }), false)

  const serialized = serializePickupWindow(MORNING, { capacity: 2, isActive: false })
  assert.equal(serialized.capacity, 2)
  assert.equal(serialized.baseCapacity, 4)
  assert.equal(serialized.capacityOverridden, true)
  assert.equal(serialized.isOpenOnDate, false)
  assert.equal(serialized.timeLabel, '10:00 am – 12:00 pm')
})

test('active reservations are only unpaid holds and confirmed bookings', () => {
  assert.deepEqual(ACTIVE_RESERVATION_STATUSES, ['RESERVED', 'CONFIRMED'])
})

test('maps order statuses onto calendar groups', () => {
  assert.equal(pickupStatusGroup('PAYMENT_REVIEW'), 'pending')
  assert.equal(pickupStatusGroup('CONFIRMED'), 'confirmed')
  assert.equal(pickupStatusGroup('PREPARING'), 'confirmed')
  assert.equal(pickupStatusGroup('READY'), 'confirmed')
  assert.equal(pickupStatusGroup('COMPLETED'), 'completed')
  assert.equal(pickupStatusGroup('CANCELLED'), 'cancelled')
  assert.equal(pickupStatusGroup('REFUNDED'), 'cancelled')
})

test('capacity is available when the slot and the day have room', async () => {
  const slot = await assertPickupCapacity(fakeClient({ slotCount: 1 }), BASE_SHOP, {
    dateISO: '2026-11-20',
    windowId: MORNING.id,
  })
  assert.equal(slot.capacity, 4)
  assert.equal(slot.reserved, 1)
  assert.equal(slot.remaining, 3)
  assert.equal(slot.dailyCapacity, null)
})

test('locked capacity checks take the day and row locks before releasing holds and counting', async () => {
  const events = []
  const client = {
    ...fakeClient({ slotCount: 2 }),
    async $queryRaw(strings, ...values) {
      const sql = strings.join('?').replace(/\s+/g, ' ').trim()
      events.push({ type: 'query', sql, values })
      return []
    },
  }
  client.pickupReservation = {
    async updateMany({ where }) {
      events.push({ type: 'release', where })
      return { count: 0 }
    },
    async count() {
      events.push({ type: 'count' })
      return 2
    },
  }

  await assertPickupCapacity(client, BASE_SHOP, {
    dateISO: '2026-11-20',
    windowId: MORNING.id,
    lock: true,
  })

  assert.match(events[0].sql, /pg_advisory_xact_lock/)
  assert.ok(events[0].values.some((value) => String(value).includes('booking:PICKUP:shop-1:2026-11-20')))
  assert.match(events[1].sql, /pickup_windows.*FOR UPDATE/)
  assert.equal(events[2].type, 'release')
  assert.equal(events[2].where.pickupDate.toISOString().slice(0, 10), '2026-11-20')
  assert.equal(events[3].type, 'count')
})

test('a full slot is rejected even when the day has room', async () => {
  await assert.rejects(
    assertPickupCapacity(fakeClient({ slotCount: 4 }), BASE_SHOP, {
      dateISO: '2026-11-20',
      windowId: MORNING.id,
    }),
    (error) => error.code === 'PICKUP_FULL' && error.statusCode === 409,
  )
})

test('the daily ceiling stops a booking even when the slot has room', async () => {
  const shop = { ...BASE_SHOP, pickupDailyCapacity: 5 }
  await assert.rejects(
    assertPickupCapacity(fakeClient({ slotCount: 1, dayCount: 5 }), shop, {
      dateISO: '2026-11-20',
      windowId: MORNING.id,
    }),
    (error) => error.code === 'PICKUP_DAY_FULL',
  )

  const slot = await assertPickupCapacity(fakeClient({ slotCount: 1, dayCount: 4 }), shop, {
    dateISO: '2026-11-20',
    windowId: MORNING.id,
  })
  assert.equal(slot.dailyRemaining, 1)
})

test('a date-specific capacity override is respected at checkout', async () => {
  const client = fakeClient({ override: { capacity: 2 }, slotCount: 2 })
  await assert.rejects(
    assertPickupCapacity(client, BASE_SHOP, {
      dateISO: '2026-11-20',
      windowId: MORNING.id,
    }),
    (error) => error.code === 'PICKUP_FULL',
  )
})

test('a slot closed for one date cannot be booked', async () => {
  const client = fakeClient({ override: { isActive: false } })
  await assert.rejects(
    assertPickupCapacity(client, BASE_SHOP, {
      dateISO: '2026-11-20',
      windowId: MORNING.id,
    }),
    (error) => error.code === 'PICKUP_WINDOW_CLOSED',
  )
})

test('a slot with zero capacity is reported as full', async () => {
  const client = fakeClient({ override: { capacity: 0 } })
  await assert.rejects(
    assertPickupCapacity(client, BASE_SHOP, {
      dateISO: '2026-11-20',
      windowId: MORNING.id,
    }),
    (error) => error.code === 'PICKUP_FULL',
  )
})

test('submitting payment proof re-books an expired slot when it is free', async () => {
  const calls = []
  const client = {
    pickupReservation: {
      async findUnique() {
        return {
          id: 'reservation-1',
          status: 'RELEASED',
          windowId: MORNING.id,
          pickupDate: new Date('2026-11-20T00:00:00.000Z'),
          expiresAt: null,
        }
      },
      async updateMany() {
        return { count: 0 }
      },
      async count() {
        return 0
      },
      async update({ data }) {
        calls.push(data)
        return { id: 'reservation-1', ...data }
      },
    },
    pickupWindow: { async findFirst() { return MORNING } },
    pickupSlotOverride: { async findUnique() { return null } },
  }

  const reservation = await holdPickupForProof(client, BASE_SHOP, {
    id: 'order-1',
    pickupDate: new Date('2026-11-20T00:00:00.000Z'),
  })
  assert.equal(reservation.status, 'RESERVED')
  assert.ok(calls[0].expiresAt instanceof Date)
  assert.ok(calls[0].expiresAt > new Date())
})

test('submitting proof locks the reservation row before renewing it', async () => {
  const events = []
  const reservation = {
    id: 'reservation-1',
    status: 'RELEASED',
    windowId: MORNING.id,
    pickupDate: new Date('2026-11-20T00:00:00.000Z'),
    expiresAt: null,
  }
  const client = {
    pickupReservation: {
      async findUnique() {
        return reservation
      },
      async updateMany() {
        return { count: 0 }
      },
      async count() {
        return 0
      },
      async update({ data }) {
        events.push('update')
        return { ...reservation, ...data }
      },
    },
    pickupWindow: { async findFirst() { return MORNING } },
    pickupSlotOverride: { async findUnique() { return null } },
    async $queryRaw(strings) {
      events.push(strings.join('?').replace(/\s+/g, ' ').trim())
      return []
    },
  }

  const saved = await holdPickupForProof(client, BASE_SHOP, {
    id: 'order-1',
    pickupDate: new Date('2026-11-20T00:00:00.000Z'),
  })
  assert.equal(saved.status, 'RESERVED')
  const rowLock = events.findIndex((entry) => /pickup_reservations.*FOR UPDATE/.test(entry))
  assert.ok(rowLock >= 0)
  assert.ok(rowLock < events.indexOf('update'))
})

test('calendar ranges start weeks on Monday and cover whole months', () => {
  assert.deepEqual(calendarRange('day', '2026-11-13'), {
    from: '2026-11-13',
    to: '2026-11-13',
  })
  assert.deepEqual(calendarRange('week', '2026-11-13'), {
    from: '2026-11-09',
    to: '2026-11-15',
  })
  assert.deepEqual(calendarRange('month', '2026-11-13'), {
    from: '2026-11-01',
    to: '2026-11-30',
  })
  assert.deepEqual(calendarRange('month', '2026-02-10'), {
    from: '2026-02-01',
    to: '2026-02-28',
  })
})

test('eachDateISO walks inclusive date ranges across month boundaries', () => {
  assert.deepEqual(eachDateISO('2026-11-29', '2026-12-02'), [
    '2026-11-29',
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
  ])
  assert.deepEqual(eachDateISO('2026-11-13', '2026-11-13'), ['2026-11-13'])
})
