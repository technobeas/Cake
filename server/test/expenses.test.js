import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_EXPENSE_CATEGORIES,
  monthRangeISO,
  serializeExpense,
} from '../src/modules/expenses/service.js'

test('ships the documented expense categories once each', () => {
  const slugs = DEFAULT_EXPENSE_CATEGORIES.map((category) => category.slug)
  assert.equal(new Set(slugs).size, slugs.length)
  for (const slug of ['rent', 'ingredients', 'packaging', 'electricity-gas', 'delivery']) {
    assert.ok(slugs.includes(slug), `${slug} should be a default category`)
  }
})

test('defaults a report range to the shop month', () => {
  assert.deepEqual(monthRangeISO({ timezone: 'Asia/Kolkata' }, '2026-11-11'), {
    from: '2026-11-01',
    to: '2026-11-11',
  })
  assert.deepEqual(monthRangeISO({ timezone: 'Asia/Kolkata' }, '2026-01-31'), {
    from: '2026-01-01',
    to: '2026-01-31',
  })
})

test('serializes an expense with its category and ISO date', () => {
  const expense = serializeExpense({
    id: 'expense-1',
    categoryId: 'category-1',
    category: { id: 'category-1', name: 'Packaging', slug: 'packaging' },
    amountPaise: 220000,
    spentOn: new Date('2026-11-01T00:00:00.000Z'),
    vendor: 'Pune Bake Supply',
    note: 'Boxes and ribbons',
    createdBy: { name: 'Meera Kapoor' },
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
  })

  assert.equal(expense.spentOn, '2026-11-01')
  assert.equal(expense.category.name, 'Packaging')
  assert.equal(expense.createdBy.name, 'Meera Kapoor')
})
