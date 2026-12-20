import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  allocateBatches,
  baseToDisplay,
  buildOrderIngredientReadiness,
  displayToBase,
  ingredientCostPaise,
  serializeIngredient,
  stockStatus,
  unitFactor,
} from '../src/modules/inventory/service.js'
import { recipeCostPaise, serializeRecipe } from '../src/modules/recipes/service.js'

test('converts display units to base units and back', () => {
  assert.equal(unitFactor('G'), 1000)
  assert.equal(unitFactor('ML'), 1000)
  assert.equal(unitFactor('PIECE'), 1)
  assert.equal(displayToBase('G', 1.5), 1500)
  assert.equal(displayToBase('PIECE', 12), 12)
  assert.equal(baseToDisplay('G', 2500), 2.5)
  assert.equal(baseToDisplay('ML', 750), 0.75)
  assert.equal(baseToDisplay('PIECE', 6), 6)
})

test('costs an ingredient amount from the per kg rate', () => {
  const flour = { unit: 'G', costPerUnitPaise: 40000 }
  assert.equal(ingredientCostPaise(flour, 200), 8000)
  assert.equal(ingredientCostPaise(flour, 1000), 40000)
  assert.equal(ingredientCostPaise({ unit: 'PIECE', costPerUnitPaise: 800 }, 6), 4800)
  assert.equal(ingredientCostPaise({ unit: 'ML', costPerUnitPaise: 25000 }, 250), 6250)
})

test('flags low and out of stock against the reorder level', () => {
  assert.equal(stockStatus({ onHand: 5000, reorderLevel: 2000 }), 'OK')
  assert.equal(stockStatus({ onHand: 1500, reorderLevel: 1500 }), 'LOW')
  assert.equal(stockStatus({ onHand: 1000, reorderLevel: 0 }), 'OK')
  assert.equal(stockStatus({ onHand: 0, reorderLevel: 2000 }), 'OUT')
  assert.equal(stockStatus({ onHand: -50, reorderLevel: 0 }), 'OUT')
})

test('serializes live stock values without losing the base quantity', () => {
  const ingredient = serializeIngredient(
    {
      id: 'ing-1',
      name: 'Cocoa powder',
      slug: 'cocoa-powder',
      category: 'Dry goods',
      unit: 'G',
      onHand: 1000,
      reorderLevel: 1500,
      costPerUnitPaise: 80000,
      isActive: true,
      notes: null,
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
      updatedAt: new Date('2026-11-01T00:00:00.000Z'),
    },
    { today: '2026-11-11' },
  )

  assert.equal(ingredient.onHand, 1)
  assert.equal(ingredient.reorderLevel, 1.5)
  assert.equal(ingredient.stockValuePaise, 80000)
  assert.equal(ingredient.status, 'LOW')
  assert.equal(ingredient.displayUnit, 'kg')
})

test('allocates stock first-expiry-first-out and reports the shortfall', () => {
  const batches = [
    {
      id: 'later',
      quantityRemaining: 1000,
      quantityReceived: 1000,
      totalCostPaise: 40000,
      expiresAt: new Date('2026-12-01T00:00:00.000Z'),
      receivedAt: new Date('2026-11-01T00:00:00.000Z'),
    },
    {
      id: 'sooner',
      quantityRemaining: 400,
      quantityReceived: 500,
      totalCostPaise: 20000,
      expiresAt: new Date('2026-11-15T00:00:00.000Z'),
      receivedAt: new Date('2026-11-05T00:00:00.000Z'),
    },
    {
      id: 'empty',
      quantityRemaining: 0,
      quantityReceived: 500,
      totalCostPaise: 20000,
      expiresAt: new Date('2026-11-10T00:00:00.000Z'),
      receivedAt: new Date('2026-10-01T00:00:00.000Z'),
    },
  ]

  const { allocations, shortfall } = allocateBatches(batches, 1800)
  assert.deepEqual(
    allocations.map((allocation) => [allocation.batchId, allocation.quantity]),
    [
      ['sooner', 400],
      ['later', 1000],
    ],
  )
  assert.equal(shortfall, 400)
})

test('builds kitchen ingredient readiness by allocating shared stock across orders', () => {
  const recipes = new Map([
    [
      'product-cake',
      {
        items: [
          { ingredientId: 'flour', quantity: 200 },
          { ingredientId: 'chocolate', quantity: 250 },
        ],
      },
    ],
  ])
  const ingredients = new Map([
    ['flour', { id: 'flour', name: 'Flour', unit: 'G', onHand: 500 }],
    ['chocolate', { id: 'chocolate', name: 'Chocolate', unit: 'G', onHand: 250 }],
  ])
  const orders = [
    { id: 'first', items: [{ productId: 'product-cake', quantity: 1 }] },
    {
      id: 'second',
      items: [
        { productId: 'product-cake', quantity: 1 },
        { productId: 'no-recipe-product', quantity: 1 },
      ],
    },
    { id: 'third', items: [{ productId: 'no-recipe-product', quantity: 2 }] },
  ]

  const readiness = buildOrderIngredientReadiness(orders, recipes, ingredients)

  assert.equal(readiness.get('first').status, 'READY')
  assert.equal(readiness.get('first').lines[0].available, 0.5)
  assert.equal(readiness.get('second').status, 'SHORT')
  assert.equal(readiness.get('second').shortages, 1)
  assert.equal(readiness.get('second').lines[0].available, 0.3)
  assert.equal(readiness.get('second').lines[0].required, 0.2)
  assert.equal(readiness.get('third').status, 'NO_RECIPE')
})

test('costs a recipe from ingredient rates and reports the margin', () => {
  const recipe = {
    id: 'recipe-1',
    version: 2,
    isActive: true,
    notes: null,
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-01T00:00:00.000Z'),
    items: [
      {
        id: 'item-1',
        quantity: 200,
        note: null,
        ingredient: {
          id: 'flour',
          name: 'Flour',
          category: 'Dry goods',
          unit: 'G',
          onHand: 5000,
          costPerUnitPaise: 40000,
          isActive: true,
        },
      },
      {
        id: 'item-2',
        quantity: 250,
        note: null,
        ingredient: {
          id: 'chocolate',
          name: 'Chocolate',
          category: 'Dry goods',
          unit: 'G',
          onHand: 100,
          costPerUnitPaise: 80000,
          isActive: true,
        },
      },
    ],
  }

  assert.equal(recipeCostPaise(recipe), 8000 + 20000)

  const serialized = serializeRecipe(recipe, { basePricePaise: 70000 })
  assert.equal(serialized.costPaise, 28000)
  assert.equal(serialized.marginPaise, 42000)
  assert.equal(serialized.marginPercent, 60)
  assert.equal(serialized.availability, 'SHORT')
  assert.equal(serialized.shortages, 1)
  assert.equal(serialized.items[1].quantity, 0.25)
  assert.equal(serialized.items[1].lineCostPaise, 20000)
})
