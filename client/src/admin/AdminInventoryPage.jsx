import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarClock,
  History,
  Loader2,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Truck,
  Warehouse,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatINR } from '../design-system/utilities/money'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'
import {
  MOVEMENT_TYPES,
  UNIT_OPTIONS,
  formatQuantity,
  lineCostPaise,
  todayISO,
  trimNumber,
  unitInfo,
} from './lib/inventory'

const EMPTY_FILTERS = { q: '', status: 'all', category: 'all' }
const TABS = [
  { key: 'ingredients', label: 'Ingredients', icon: Warehouse },
  { key: 'suppliers', label: 'Suppliers', icon: Truck },
  { key: 'ledger', label: 'Stock ledger', icon: History },
]

function toPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

function toRupees(paise) {
  return String(Number((Number(paise || 0) / 100).toFixed(2)))
}

function formatDateTime(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AdminInventoryPage() {
  const { can } = useAdminAuth()
  const canManage = can('inventory.manage')
  const [tab, setTab] = useState('ingredients')
  const [data, setData] = useState(null)
  const [suppliers, setSuppliers] = useState([])
  const [ledger, setLedger] = useState({ movements: [], meta: null })
  const [loading, setLoading] = useState(true)
  const [ledgerLoading, setLedgerLoading] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [editingIngredient, setEditingIngredient] = useState(null)
  const [movementFor, setMovementFor] = useState(null)
  const [editingSupplier, setEditingSupplier] = useState(null)
  const [settingsBusy, setSettingsBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [inventory, supplierList] = await Promise.all([
        adminApi.getInventory(),
        adminApi.listSuppliers(),
      ])
      setData(inventory)
      setSuppliers(supplierList)
    } catch (loadError) {
      setError(loadError?.message || 'Inventory could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const loadLedger = useCallback(async (page = 1) => {
    setLedgerLoading(true)
    try {
      const result = await adminApi.listStockMovements({ page, limit: 25 })
      setLedger(result)
    } catch (loadError) {
      setError(loadError?.message || 'The stock ledger could not be loaded.')
    } finally {
      setLedgerLoading(false)
    }
  }, [])

  useEffect(() => {
    if (tab === 'ledger' && ledger.movements.length === 0) loadLedger(1)
  }, [tab, ledger.movements.length, loadLedger])

  const ingredients = data?.ingredients ?? []
  const categories = data?.categories ?? []

  const filtered = useMemo(() => {
    const query = filters.q.trim().toLowerCase()
    return ingredients.filter((ingredient) => {
      if (filters.status === 'low' && ingredient.status !== 'LOW') return false
      if (filters.status === 'out' && ingredient.status !== 'OUT') return false
      if (filters.status === 'expiring' && ingredient.expiringBase <= 0) return false
      if (filters.category !== 'all' && ingredient.category !== filters.category) return false
      if (!query) return true
      return (
        ingredient.name.toLowerCase().includes(query) ||
        ingredient.category.toLowerCase().includes(query)
      )
    })
  }, [ingredients, filters])

  const summary = data?.summary ?? {
    ingredients: 0,
    lowStock: 0,
    outOfStock: 0,
    expiring: 0,
    stockValuePaise: 0,
  }
  const autoDeduct = data?.settings?.autoDeductOnPreparation ?? true
  const hasFilters = Boolean(filters.q.trim() || filters.status !== 'all' || filters.category !== 'all')

  async function toggleAutoDeduct(next) {
    setSettingsBusy(true)
    setError('')
    try {
      await adminApi.updateShop({ autoDeductIngredients: next })
      setData((current) =>
        current
          ? {
              ...current,
              settings: { ...current.settings, autoDeductOnPreparation: next },
            }
          : current,
      )
      setFeedback(
        next
          ? 'Recipes will deduct stock when an order starts preparation.'
          : 'Stock deduction on preparation is paused. Movements stay manual.',
      )
    } catch (updateError) {
      setError(updateError?.message || 'That setting could not be saved.')
    } finally {
      setSettingsBusy(false)
    }
  }

  function handleIngredientSaved(ingredient, created) {
    setFeedback(
      created
        ? `${ingredient.name} was added to the pantry.`
        : `${ingredient.name} was updated.`,
    )
    setEditingIngredient(null)
    load()
  }

  function handleMovementSaved(result) {
    setFeedback(
      `${result.ingredient.name} now has ${formatQuantity(
        result.ingredient.unit,
        result.ingredient.onHand,
      )} on hand.`,
    )
    setMovementFor(null)
    setLedger({ movements: [], meta: null })
    load()
  }

  function handleSupplierSaved(supplier, created) {
    setFeedback(created ? `${supplier.name} was added.` : `${supplier.name} was updated.`)
    setEditingSupplier(null)
    load()
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Inventory
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Track ingredients, purchases, wastage and expiry so the kitchen knows what is on the
            shelf before a cake is promised.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={load}>
            Refresh
          </Button>
          {canManage ? (
            <Button
              size="sm"
              icon={Plus}
              onClick={() => setEditingIngredient({ ingredient: null })}
            >
              Add ingredient
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Inventory updated">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Inventory update failed">
          {error}
        </Notice>
      ) : null}

      <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Stock value"
          value={formatINR(summary.stockValuePaise)}
          hint={`${summary.ingredients} active ingredients`}
        />
        <Stat label="Low stock" value={summary.lowStock} hint="At or below reorder level" />
        <Stat label="Out of stock" value={summary.outOfStock} hint="Needs a purchase" />
        <Stat label="Expiring soon" value={summary.expiring} hint="Within 7 days" />
      </dl>

      <div className="mt-5 flex flex-col gap-4 rounded-md border border-line/75 bg-paper px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[0.7rem] font-medium text-ink">Deduct stock when preparation starts</p>
          <p className="mt-1 text-[0.68rem] leading-relaxed text-muted">
            Recipe quantities are deducted once when an order enters the kitchen. Manual movements
            remain available either way.
          </p>
        </div>
        {canManage ? (
          <Toggle
            checked={autoDeduct}
            onChange={toggleAutoDeduct}
            disabled={settingsBusy || loading}
            label="Deduct recipe stock when preparation starts"
          />
        ) : (
          <Badge tone={autoDeduct ? 'success' : 'neutral'} dot>
            {autoDeduct ? 'Automatic' : 'Manual'}
          </Badge>
        )}
      </div>

      <div className="mt-8 flex flex-wrap gap-1 border-b border-line/70" role="tablist" aria-label="Inventory views">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'inline-flex items-center gap-2 border-b-2 px-4 py-3 text-[0.64rem] font-medium uppercase tracking-[0.16em] transition-colors',
              tab === key
                ? 'border-brand text-ink'
                : 'border-transparent text-muted hover:text-ink',
            )}
          >
            <Icon className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'ingredients' ? (
        <>
          <div className="mt-5 rounded-md border border-line/75 bg-paper p-4 sm:p-5">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_12rem_14rem]">
              <Field label="Search ingredients" htmlFor="inventory-search">
                <span className="relative block">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <Input
                    id="inventory-search"
                    type="search"
                    value={filters.q}
                    onChange={(event) =>
                      setFilters((current) => ({ ...current, q: event.target.value }))
                    }
                    placeholder="Cocoa, cream, packaging…"
                    className="pl-10"
                  />
                </span>
              </Field>
              <Field label="Stock status" htmlFor="inventory-status">
                <Select
                  id="inventory-status"
                  value={filters.status}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, status: event.target.value }))
                  }
                >
                  <option value="all">All stock</option>
                  <option value="low">Low stock</option>
                  <option value="out">Out of stock</option>
                  <option value="expiring">Expiring soon</option>
                </Select>
              </Field>
              <Field label="Category" htmlFor="inventory-category">
                <Select
                  id="inventory-category"
                  value={filters.category}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, category: event.target.value }))
                  }
                >
                  <option value="all">All categories</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {hasFilters ? (
              <p className="mt-3 text-[0.68rem] text-muted">
                Showing {filtered.length} of {ingredients.length} ingredients.
                <button
                  type="button"
                  onClick={() => setFilters(EMPTY_FILTERS)}
                  className="ml-2 text-ink underline decoration-brand/40 underline-offset-4 hover:text-brand"
                >
                  Clear filters
                </button>
              </p>
            ) : null}
          </div>

          {loading ? (
            <Loading label="Reading the pantry" />
          ) : ingredients.length === 0 ? (
            <div className="mt-6 rounded-md border border-line/75 bg-paper">
              <EmptyState
                icon={Warehouse}
                title="The pantry is empty"
                description="Add your first ingredient with its opening stock and reorder level. Recipes and the kitchen board will start using it straight away."
                action={
                  canManage ? (
                    <Button icon={Plus} onClick={() => setEditingIngredient({ ingredient: null })}>
                      Add the first ingredient
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-6 rounded-md border border-line/75 bg-paper">
              <EmptyState
                icon={Package}
                title="No ingredients match"
                description="Try another search term, category or stock status."
                action={
                  <Button variant="outline" onClick={() => setFilters(EMPTY_FILTERS)}>
                    Clear filters
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="mt-5 overflow-x-auto rounded-md border border-line/75 bg-paper">
              <table className="w-full min-w-[54rem] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line/70 bg-sand/25">
                    <Th>Ingredient</Th>
                    <Th>On hand</Th>
                    <Th>Reorder at</Th>
                    <Th>Cost</Th>
                    <Th>Stock value</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((ingredient) => (
                    <tr key={ingredient.id} className="border-b border-line/45 last:border-0">
                      <td className="px-4 py-3.5">
                        <p className="text-[0.82rem] font-medium text-ink">
                          {ingredient.name}
                          {!ingredient.isActive ? (
                            <span className="ml-2 text-[0.6rem] uppercase tracking-[0.14em] text-muted">
                              paused
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-[0.64rem] uppercase tracking-[0.13em] text-muted">
                          {ingredient.category}
                        </p>
                        {ingredient.expiringBase > 0 ? (
                          <p className="mt-1 inline-flex items-center gap-1 text-[0.64rem] text-warning">
                            <CalendarClock className="size-3" aria-hidden="true" />
                            {formatQuantity(ingredient.unit, ingredient.expiring)} expires by{' '}
                            {ingredient.nextExpiry}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-[0.82rem] tabular-nums text-ink">
                        {formatQuantity(ingredient.unit, ingredient.onHand)}
                      </td>
                      <td className="px-4 py-3.5 text-[0.78rem] tabular-nums text-muted">
                        {ingredient.reorderLevel > 0
                          ? formatQuantity(ingredient.unit, ingredient.reorderLevel)
                          : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-[0.78rem] tabular-nums text-muted">
                        {formatINR(ingredient.costPerUnitPaise)}{' '}
                        <span className="text-[0.62rem] uppercase tracking-[0.1em]">
                          {unitInfo(ingredient.unit).costLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[0.78rem] tabular-nums text-ink">
                        {formatINR(ingredient.stockValuePaise)}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          tone={
                            ingredient.status === 'OUT'
                              ? 'danger'
                              : ingredient.status === 'LOW'
                                ? 'warning'
                                : 'success'
                          }
                          dot
                        >
                          {ingredient.statusLabel}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex justify-end gap-2">
                          {canManage ? (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                icon={PackagePlus}
                                onClick={() => setMovementFor(ingredient)}
                              >
                                Stock
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={Pencil}
                                aria-label={`Edit ${ingredient.name}`}
                                onClick={() => setEditingIngredient({ ingredient })}
                              >
                                Edit
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {tab === 'suppliers' ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[0.72rem] text-muted">
              Suppliers are attached to purchase batches so you can trace where stock came from.
            </p>
            {canManage ? (
              <Button size="sm" icon={Plus} onClick={() => setEditingSupplier({ supplier: null })}>
                Add supplier
              </Button>
            ) : null}
          </div>

          {loading ? (
            <Loading label="Loading suppliers" />
          ) : suppliers.length === 0 ? (
            <div className="mt-5 rounded-md border border-line/75 bg-paper">
              <EmptyState
                icon={Truck}
                title="No suppliers yet"
                description="Add the shops and farms you buy from. Purchases can then be linked to a supplier."
                action={
                  canManage ? (
                    <Button icon={Plus} onClick={() => setEditingSupplier({ supplier: null })}>
                      Add the first supplier
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : (
            <ul className="mt-5 grid gap-3 lg:grid-cols-2">
              {suppliers.map((supplier) => (
                <li
                  key={supplier.id}
                  className="rounded-md border border-line/75 bg-paper px-5 py-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[0.9rem] font-medium text-ink">{supplier.name}</p>
                        <Badge tone={supplier.isActive ? 'success' : 'neutral'} dot>
                          {supplier.isActive ? 'Active' : 'Paused'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[0.72rem] text-muted">
                        {[supplier.phone, supplier.email].filter(Boolean).join(' · ') || 'No contact details'}
                      </p>
                      {supplier.notes ? (
                        <p className="mt-2 text-[0.7rem] leading-relaxed text-muted">{supplier.notes}</p>
                      ) : null}
                    </div>
                    {canManage ? (
                      <Button
                        variant="outline"
                        size="sm"
                        icon={Pencil}
                        onClick={() => setEditingSupplier({ supplier })}
                      >
                        Edit
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === 'ledger' ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[0.72rem] text-muted">
              Every purchase, consumption, wastage and adjustment is recorded with its value.
            </p>
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              loading={ledgerLoading}
              onClick={() => loadLedger(ledger.meta?.page ?? 1)}
            >
              Refresh ledger
            </Button>
          </div>

          {ledgerLoading && ledger.movements.length === 0 ? (
            <Loading label="Reading stock history" />
          ) : ledger.movements.length === 0 ? (
            <div className="mt-5 rounded-md border border-line/75 bg-paper">
              <EmptyState
                icon={History}
                title="No stock movements yet"
                description="Record a purchase or open stock and the ledger will start filling in."
              />
            </div>
          ) : (
            <>
              <div className="mt-5 overflow-x-auto rounded-md border border-line/75 bg-paper">
                <table className="w-full min-w-[52rem] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line/70 bg-sand/25">
                      <Th>When</Th>
                      <Th>Ingredient</Th>
                      <Th>Type</Th>
                      <Th>Quantity</Th>
                      <Th>Value</Th>
                      <Th>Reference</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.movements.map((movement) => (
                      <tr key={movement.id} className="border-b border-line/45 last:border-0">
                        <td className="px-4 py-3 text-[0.72rem] text-muted">
                          {formatDateTime(movement.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-[0.8rem] text-ink">
                          {movement.ingredient?.name ?? 'Ingredient'}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            tone={
                              movement.type === 'CONSUMPTION'
                                ? 'info'
                                : movement.type === 'WASTAGE'
                                  ? 'danger'
                                  : movement.type === 'PURCHASE'
                                    ? 'success'
                                    : 'neutral'
                            }
                          >
                            {movement.type.toLowerCase()}
                          </Badge>
                        </td>
                        <td
                          className={cn(
                            'px-4 py-3 text-[0.78rem] tabular-nums',
                            movement.quantityBase < 0 ? 'text-danger' : 'text-success',
                          )}
                        >
                          {movement.quantityBase > 0 ? '+' : ''}
                          {trimNumber(movement.quantity)} {movement.quantityUnitLabel}
                        </td>
                        <td className="px-4 py-3 text-[0.78rem] tabular-nums text-muted">
                          {formatINR(movement.valuePaise)}
                        </td>
                        <td className="px-4 py-3 text-[0.68rem] leading-relaxed text-muted">
                          {movement.order ? `Order ${movement.order.code}` : null}
                          {movement.supplier ? `${movement.order ? ' · ' : ''}${movement.supplier.name}` : null}
                          {movement.reason ? `${movement.order || movement.supplier ? ' · ' : ''}${movement.reason}` : null}
                          {!movement.order && !movement.supplier && !movement.reason ? '—' : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {ledger.meta && ledger.meta.pages > 1 ? (
                <div className="mt-4 flex items-center justify-between text-[0.68rem] text-muted">
                  <span>
                    Page {ledger.meta.page} of {ledger.meta.pages} · {ledger.meta.total} movements
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={ledger.meta.page <= 1 || ledgerLoading}
                      onClick={() => loadLedger(ledger.meta.page - 1)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={ledger.meta.page >= ledger.meta.pages || ledgerLoading}
                      onClick={() => loadLedger(ledger.meta.page + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {editingIngredient ? (
        <IngredientDialog
          key={editingIngredient.ingredient?.id ?? 'new-ingredient'}
          ingredient={editingIngredient.ingredient}
          categories={categories}
          onClose={() => setEditingIngredient(null)}
          onSaved={handleIngredientSaved}
        />
      ) : null}

      {movementFor ? (
        <StockMovementDialog
          key={movementFor.id}
          ingredient={movementFor}
          suppliers={suppliers}
          onClose={() => setMovementFor(null)}
          onSaved={handleMovementSaved}
        />
      ) : null}

      {editingSupplier ? (
        <SupplierDialog
          key={editingSupplier.supplier?.id ?? 'new-supplier'}
          supplier={editingSupplier.supplier}
          onClose={() => setEditingSupplier(null)}
          onSaved={handleSupplierSaved}
        />
      ) : null}
    </Container>
  )
}

function Stat({ label, value, hint }) {
  return (
    <div className="rounded-md border border-line/70 bg-paper px-4 py-4">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</dt>
      <dd className="mt-2 font-display text-2xl leading-none tabular-nums text-ink">{value}</dd>
      <dd className="mt-2 text-[0.64rem] text-muted">{hint}</dd>
    </div>
  )
}

function Th({ children, className }) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-3 text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted',
        className,
      )}
    >
      {children}
    </th>
  )
}

function Loading({ label }) {
  return (
    <div className="flex min-h-56 items-center justify-center">
      <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
        <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
        {label}
      </div>
    </div>
  )
}

function IngredientDialog({ ingredient, categories, onClose, onSaved }) {
  const isEditing = Boolean(ingredient)
  const [form, setForm] = useState(() => ({
    name: ingredient?.name ?? '',
    category: ingredient?.category ?? 'General',
    unit: ingredient?.unit ?? 'G',
    openingStock: '',
    reorderLevel: ingredient ? trimNumber(ingredient.reorderLevel) : '',
    costRupees: ingredient ? toRupees(ingredient.costPerUnitPaise) : '',
    isActive: ingredient?.isActive ?? true,
    notes: ingredient?.notes ?? '',
  }))
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const meta = unitInfo(form.unit)

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
    if (saveError) setSaveError('')
  }

  function validate() {
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Give the ingredient a name.'
    if (form.openingStock !== '' && Number(form.openingStock) < 0) {
      next.openingStock = 'Opening stock cannot be negative.'
    }
    if (form.reorderLevel !== '' && Number(form.reorderLevel) < 0) {
      next.reorderLevel = 'Reorder level cannot be negative.'
    }
    if (form.costRupees !== '' && Number(form.costRupees) < 0) {
      next.costRupees = 'Cost cannot be negative.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function submit(event) {
    event.preventDefault()
    if (!validate()) return
    setSubmitting(true)
    setSaveError('')

    const payload = {
      name: form.name.trim(),
      category: form.category.trim() || 'General',
      unit: form.unit,
      reorderLevel: Number(form.reorderLevel || 0),
      costPerUnitPaise: toPaise(form.costRupees),
      isActive: form.isActive,
      notes: form.notes.trim() || undefined,
      ...(isEditing ? {} : { openingStock: Number(form.openingStock || 0) }),
    }

    try {
      const saved = isEditing
        ? await adminApi.updateIngredient(ingredient.id, payload)
        : await adminApi.createIngredient(payload)
      onSaved(saved, !isEditing)
    } catch (error) {
      setSaveError(error?.message || 'The ingredient could not be saved.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      size="md"
      onClose={submitting ? () => {} : onClose}
      title={isEditing ? `Edit ${ingredient.name}` : 'Add an ingredient'}
      description={`Quantities are tracked in ${meta.displayLabel} and cost is stored ${meta.costLabel}.`}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="ingredient-form" size="sm" loading={submitting}>
            {isEditing ? 'Save ingredient' : 'Add ingredient'}
          </Button>
        </div>
      }
    >
      <form id="ingredient-form" onSubmit={submit} className="px-6 py-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Ingredient"
            htmlFor="ingredient-name"
            required
            error={errors.name}
            errorId="ingredient-name-error"
          >
            <Input
              id="ingredient-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Cocoa powder"
            />
          </Field>

          <Field label="Category" htmlFor="ingredient-category">
            <Input
              id="ingredient-category"
              list="ingredient-categories"
              value={form.category}
              onChange={(event) => update('category', event.target.value)}
              placeholder="Dry goods"
            />
            <datalist id="ingredient-categories">
              {['Dry goods', 'Dairy', 'Chocolate', 'Produce', 'Flavouring', 'Packaging', ...categories].map(
                (category) => (
                  <option key={category} value={category} />
                ),
              )}
            </datalist>
          </Field>

          <Field
            label="Unit"
            htmlFor="ingredient-unit"
            hint={isEditing ? 'The unit is locked once movements exist.' : undefined}
          >
            <Select
              id="ingredient-unit"
              value={form.unit}
              onChange={(event) => update('unit', event.target.value)}
            >
              {UNIT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label={`Cost ${meta.costLabel} (₹)`}
            htmlFor="ingredient-cost"
            error={errors.costRupees}
            errorId="ingredient-cost-error"
            hint="Used for recipe costing and stock value."
          >
            <Input
              id="ingredient-cost"
              type="number"
              min="0"
              step="0.01"
              value={form.costRupees}
              onChange={(event) => update('costRupees', event.target.value)}
              placeholder="400"
            />
          </Field>

          {!isEditing ? (
            <Field
              label={`Opening stock (${meta.displayLabel})`}
              htmlFor="ingredient-opening"
              error={errors.openingStock}
              errorId="ingredient-opening-error"
              hint="Creates the first stock batch and ledger entry."
            >
              <Input
                id="ingredient-opening"
                type="number"
                min="0"
                step="0.01"
                value={form.openingStock}
                onChange={(event) => update('openingStock', event.target.value)}
                placeholder="5"
              />
            </Field>
          ) : null}

          <Field
            label={`Reorder at (${meta.displayLabel})`}
            htmlFor="ingredient-reorder"
            error={errors.reorderLevel}
            errorId="ingredient-reorder-error"
            hint="The kitchen flags the ingredient when stock falls to this level."
          >
            <Input
              id="ingredient-reorder"
              type="number"
              min="0"
              step="0.01"
              value={form.reorderLevel}
              onChange={(event) => update('reorderLevel', event.target.value)}
              placeholder="2"
            />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Notes" htmlFor="ingredient-notes" optional>
              <Textarea
                id="ingredient-notes"
                rows={3}
                value={form.notes}
                onChange={(event) => update('notes', event.target.value)}
                placeholder="Brand, supplier preference, storage notes…"
              />
            </Field>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-md border border-line/70 bg-sand/25 px-4 py-3 sm:col-span-2">
            <div>
              <p className="text-[0.7rem] font-medium text-ink">Available for recipes</p>
              <p className="mt-0.5 text-[0.66rem] text-muted">
                Paused ingredients keep their history but stop appearing in new recipe lines.
              </p>
            </div>
            <Toggle
              checked={form.isActive}
              onChange={(next) => update('isActive', next)}
              label="Available for recipes"
            />
          </div>
        </div>

        {saveError ? (
          <p role="alert" className="mt-4 text-[0.74rem] text-danger">
            {saveError}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}

function StockMovementDialog({ ingredient, suppliers, onClose, onSaved }) {
  const meta = unitInfo(ingredient.unit)
  const [form, setForm] = useState({
    type: 'PURCHASE',
    quantity: '',
    totalCostRupees: '',
    expiresAt: '',
    supplierId: '',
    reason: '',
    note: '',
  })
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
    if (saveError) setSaveError('')
  }

  const quantityNumber = Number(form.quantity || 0)
  const signedQuantity = form.type === 'ADJUSTMENT' ? quantityNumber : Math.abs(quantityNumber)
  const resultingOnHand = Number(ingredient.onHand) + signedQuantity
  const estimatedValue =
    form.type === 'PURCHASE' && form.totalCostRupees !== ''
      ? toPaise(form.totalCostRupees)
      : lineCostPaise(ingredient.costPerUnitPaise, Math.abs(signedQuantity))

  function validate() {
    const next = {}
    if (quantityNumber === 0) {
      next.quantity = 'Enter a quantity. Use a minus sign to remove stock in an adjustment.'
    }
    if (form.type !== 'ADJUSTMENT' && quantityNumber < 0) {
      next.quantity = 'Use a positive quantity for purchases, consumption and wastage.'
    }
    if (form.type === 'PURCHASE' && form.totalCostRupees === '') {
      next.totalCostRupees = 'Enter the total amount paid.'
    }
    if (form.type === 'PURCHASE' && Number(form.totalCostRupees) < 0) {
      next.totalCostRupees = 'The amount cannot be negative.'
    }
    if (form.expiresAt && form.expiresAt < todayISO()) {
      next.expiresAt = 'Choose today or a future expiry date.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function submit(event) {
    event.preventDefault()
    if (!validate()) return
    setSubmitting(true)
    setSaveError('')

    try {
      const result = await adminApi.recordStockMovement(ingredient.id, {
        type: form.type,
        quantity: signedQuantity,
        ...(form.type === 'PURCHASE'
          ? { totalCostPaise: toPaise(form.totalCostRupees) }
          : {}),
        ...(form.type === 'PURCHASE' && form.supplierId ? { supplierId: form.supplierId } : {}),
        ...(form.expiresAt ? { expiresAt: form.expiresAt } : {}),
        ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
        ...(form.note.trim() ? { note: form.note.trim() } : {}),
      })
      onSaved(result)
    } catch (error) {
      setSaveError(error?.message || 'The stock movement could not be recorded.')
    } finally {
      setSubmitting(false)
    }
  }

  const isPurchase = form.type === 'PURCHASE'

  return (
    <Dialog
      open
      size="md"
      onClose={submitting ? () => {} : onClose}
      title={`Stock movement · ${ingredient.name}`}
      description={`On hand now: ${formatQuantity(ingredient.unit, ingredient.onHand)}. Tracked in ${
        meta.displayLabel
      }.`}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="stock-movement-form" size="sm" loading={submitting}>
            Record movement
          </Button>
        </div>
      }
    >
      <form id="stock-movement-form" onSubmit={submit} className="px-6 py-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Movement type" htmlFor="movement-type">
            <Select
              id="movement-type"
              value={form.type}
              onChange={(event) => update('type', event.target.value)}
            >
              {MOVEMENT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label={`Quantity (${meta.displayLabel})`}
            htmlFor="movement-quantity"
            required
            error={errors.quantity}
            errorId="movement-quantity-error"
            hint={
              form.type === 'ADJUSTMENT'
                ? 'Positive adds stock, negative removes it.'
                : 'How much moved in this event.'
            }
          >
            <Input
              id="movement-quantity"
              type="number"
              step="0.01"
              value={form.quantity}
              onChange={(event) => update('quantity', event.target.value)}
              placeholder="1"
            />
          </Field>

          {isPurchase ? (
            <>
              <Field
                label="Total paid (₹)"
                htmlFor="movement-cost"
                required
                error={errors.totalCostRupees}
                errorId="movement-cost-error"
                hint="The full bill for this purchase. It sets the latest cost per unit."
              >
                <Input
                  id="movement-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.totalCostRupees}
                  onChange={(event) => update('totalCostRupees', event.target.value)}
                  placeholder="400"
                />
              </Field>

              <Field label="Supplier" htmlFor="movement-supplier" optional>
                <Select
                  id="movement-supplier"
                  value={form.supplierId}
                  onChange={(event) => update('supplierId', event.target.value)}
                >
                  <option value="">No supplier</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          ) : null}

          <Field
            label="Expires on"
            htmlFor="movement-expiry"
            optional
            error={errors.expiresAt}
            errorId="movement-expiry-error"
            hint="Batch expiry feeds the expiring-soon alert."
          >
            <Input
              id="movement-expiry"
              type="date"
              value={form.expiresAt}
              onChange={(event) => update('expiresAt', event.target.value)}
            />
          </Field>

          <Field label="Reason" htmlFor="movement-reason" optional>
            <Input
              id="movement-reason"
              value={form.reason}
              onChange={(event) => update('reason', event.target.value)}
              placeholder={isPurchase ? 'Weekly grocery run' : 'Tasting and trim'}
            />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Note" htmlFor="movement-note" optional>
              <Textarea
                id="movement-note"
                rows={3}
                value={form.note}
                onChange={(event) => update('note', event.target.value)}
                placeholder="Invoice number, batch, anything the kitchen should know…"
              />
            </Field>
          </div>
        </div>

        <div className="mt-5 rounded-sm bg-sand/45 px-3 py-2.5 text-[0.68rem] leading-relaxed text-muted">
          On hand after this movement:{' '}
          <span
            className={cn(
              'font-medium tabular-nums',
              resultingOnHand < 0 ? 'text-danger' : 'text-ink',
            )}
          >
            {formatQuantity(ingredient.unit, resultingOnHand)}
          </span>
          {resultingOnHand < 0 ? ' · this will show as out of stock' : ''}
          {' · '}recorded value {formatINR(estimatedValue)}.
        </div>

        {saveError ? (
          <p role="alert" className="mt-4 text-[0.74rem] text-danger">
            {saveError}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}

function SupplierDialog({ supplier, onClose, onSaved }) {
  const isEditing = Boolean(supplier)
  const [form, setForm] = useState({
    name: supplier?.name ?? '',
    phone: supplier?.phone ?? '',
    email: supplier?.email ?? '',
    notes: supplier?.notes ?? '',
    isActive: supplier?.isActive ?? true,
  })
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
    if (saveError) setSaveError('')
  }

  async function submit(event) {
    event.preventDefault()
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Give the supplier a name.'
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'Enter a valid email or leave it blank.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    setSaveError('')
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || '',
        notes: form.notes.trim() || undefined,
        isActive: form.isActive,
      }
      const saved = isEditing
        ? await adminApi.updateSupplier(supplier.id, payload)
        : await adminApi.createSupplier(payload)
      onSaved(saved, !isEditing)
    } catch (error) {
      setSaveError(error?.message || 'The supplier could not be saved.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      size="sm"
      onClose={submitting ? () => {} : onClose}
      title={isEditing ? `Edit ${supplier.name}` : 'Add a supplier'}
      description="Keep the contact handy for purchase batches and reorder calls."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="supplier-form" size="sm" loading={submitting}>
            {isEditing ? 'Save supplier' : 'Add supplier'}
          </Button>
        </div>
      }
    >
      <form id="supplier-form" onSubmit={submit} className="px-6 py-6">
        <div className="grid gap-5">
          <Field
            label="Supplier name"
            htmlFor="supplier-name"
            required
            error={errors.name}
            errorId="supplier-name-error"
          >
            <Input
              id="supplier-name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Pune Bake Supply"
            />
          </Field>

          <Field label="Phone" htmlFor="supplier-phone" optional>
            <Input
              id="supplier-phone"
              value={form.phone}
              onChange={(event) => update('phone', event.target.value)}
              placeholder="98220 11111"
            />
          </Field>

          <Field
            label="Email"
            htmlFor="supplier-email"
            optional
            error={errors.email}
            errorId="supplier-email-error"
          >
            <Input
              id="supplier-email"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="orders@supplier.com"
            />
          </Field>

          <Field label="Notes" htmlFor="supplier-notes" optional>
            <Textarea
              id="supplier-notes"
              rows={3}
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
              placeholder="Delivery days, minimum order, payment terms…"
            />
          </Field>

          <div className="flex items-center justify-between gap-4 rounded-md border border-line/70 bg-sand/25 px-4 py-3">
            <p className="text-[0.7rem] font-medium text-ink">Currently purchasing</p>
            <Toggle
              checked={form.isActive}
              onChange={(next) => update('isActive', next)}
              label="Currently purchasing from this supplier"
            />
          </div>
        </div>

        {saveError ? (
          <p role="alert" className="mt-4 text-[0.74rem] text-danger">
            {saveError}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}
