import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  leadDaysForHours,
  maxPreparationHours,
  productPreparationHours,
} from '../src/lib/preparation.js'

test('per-cake preparation hours use the new field and old day values as fallback', () => {
  assert.equal(productPreparationHours({ preparationHours: 96, preparationDays: 2 }), 96)
  assert.equal(productPreparationHours({ preparationHours: 42 }), 42)
  assert.equal(productPreparationHours({ preparationDays: 2 }), 48)
  assert.equal(productPreparationHours({}), 0)
})

test('hour notice rounds up to whole calendar days for slot dates', () => {
  assert.equal(leadDaysForHours(0), 0)
  assert.equal(leadDaysForHours(24), 1)
  assert.equal(leadDaysForHours(42), 2)
  assert.equal(leadDaysForHours(48), 2)
  assert.equal(leadDaysForHours(72), 3)
  assert.equal(leadDaysForHours(96), 4)
})

test('a cart uses the longest notice among its cakes', () => {
  assert.equal(
    maxPreparationHours([
      { preparationHours: 42 },
      { preparationHours: 72 },
      { preparationHours: 96 },
    ]),
    96,
  )
  assert.equal(
    maxPreparationHours([{ preparationHours: 42 }, { preparationDays: 2 }]),
    48,
  )
})
