import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  ChefHat,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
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
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatINR } from '../design-system/utilities/money'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'
import { formatQuantity, lineCostPaise, trimNumber, unitInfo } from './lib/inventory'

export function AdminRecipesPage() {
  const { can } = useAdminAuth()
  const canManage = can('recipes.manage')
  const [rows, setRows] = useState([])
  const [summary, setSummary] = useState(null)
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [ingredients, setIngredients] = useState([])
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [editing, setEditing] = useState(null)

  const load = useCallback(
    async (nextPage = page, nextQuery = query) => {
      setLoading(true)
      setError('')
      try {
        const [result, inventory] = await Promise.all([
          adminApi.listRecipes({ page: nextPage, limit: 20, q: nextQuery.trim() || undefined }),
          adminApi.getInventory(),
        ])
        setRows(result.rows)
        setSummary(result.summary)
        setMeta(result.meta)
        setIngredients(inventory?.ingredients ?? [])
      } catch (loadError) {
        setError(loadError?.message || 'Recipes could not be loaded.')
      } finally {
        setLoading(false)
      }
    },
    [page, query],
  )

  useEffect(() => {
    load(1, '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function search(event) {
    event.preventDefault()
    setPage(1)
    load(1, query)
  }

  function handleSaved(result) {
    setFeedback(
      result.recipe
        ? `${result.product.name} now uses recipe v${result.recipe.version} at ${formatINR(
            result.recipe.costPaise,
          )} food cost.`
        : `${result.product.name} no longer has an active recipe.`,
    )
    setEditing(null)
    load(page, query)
  }

  const cards = [
    { label: 'Cakes', value: summary?.products ?? 0, hint: 'In the live catalogue' },
    { label: 'With recipe', value: summary?.withRecipe ?? 0, hint: 'Costed cakes' },
    { label: 'Missing recipe', value: summary?.missingRecipe ?? 0, hint: 'No ingredient costing' },
    { label: 'Below cost', value: summary?.belowCost ?? 0, hint: 'Price under food cost' },
  ]

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Recipes
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Connect each cake to its ingredients. Recipe quantities power food-cost estimates and
            the stock the kitchen deducts when preparation begins.
          </p>
        </div>
        <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={() => load(page, query)}>
          Refresh
        </Button>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Recipe updated">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Recipes unavailable">
          {error}
        </Notice>
      ) : null}

      <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-md border border-line/70 bg-paper px-4 py-4">
            <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">
              {card.label}
            </dt>
            <dd className="mt-2 font-display text-2xl leading-none tabular-nums text-ink">
              {card.value}
            </dd>
            <dd className="mt-2 text-[0.64rem] text-muted">{card.hint}</dd>
          </div>
        ))}
      </dl>

      <form onSubmit={search} className="mt-7 rounded-md border border-line/75 bg-paper p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Search cakes" htmlFor="recipe-search" className="flex-1">
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="recipe-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Chocolate truffle, black forest…"
                className="pl-10"
              />
            </span>
          </Field>
          <Button type="submit" variant="outline" size="sm" loading={loading}>
            Search
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="flex min-h-56 items-center justify-center">
          <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Costing the catalogue
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={BookOpen}
            title="No cakes match"
            description="Try a different search. Recipes appear for every cake in the catalogue."
          />
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-md border border-line/75 bg-paper">
          <table className="w-full min-w-[56rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-line/70 bg-sand/25">
                <Th>Cake</Th>
                <Th>Price</Th>
                <Th>Recipe cost</Th>
                <Th>Margin</Th>
                <Th>Food cost</Th>
                <Th>Stock</Th>
                <Th className="text-right">Recipe</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const recipe = row.recipe
                return (
                  <tr key={row.product.id} className="border-b border-line/45 last:border-0">
                    <td className="px-4 py-3.5">
                      <p className="text-[0.84rem] font-medium text-ink">{row.product.name}</p>
                      <p className="mt-0.5 text-[0.63rem] uppercase tracking-[0.13em] text-muted">
                        {row.product.category?.name ?? 'Uncategorised'} ·{' '}
                        {row.product.status.toLowerCase()}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-[0.8rem] tabular-nums text-ink">
                      {formatINR(row.product.basePricePaise)}
                    </td>
                    <td className="px-4 py-3.5 text-[0.8rem] tabular-nums text-ink">
                      {recipe ? formatINR(recipe.costPaise) : '—'}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3.5 text-[0.8rem] tabular-nums',
                        recipe && recipe.marginPaise < 0 ? 'text-danger' : 'text-ink',
                      )}
                    >
                      {recipe ? (
                        <>
                          {formatINR(recipe.marginPaise)}
                          <span className="ml-1.5 text-[0.64rem] text-muted">
                            {recipe.marginPercent}%
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[0.8rem] tabular-nums text-muted">
                      {recipe ? `${recipe.foodCostPercent}%` : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      {recipe ? (
                        <Badge
                          tone={
                            recipe.availability === 'SHORT'
                              ? 'warning'
                              : recipe.availability === 'READY'
                                ? 'success'
                                : 'neutral'
                          }
                          dot
                        >
                          {recipe.availability === 'SHORT'
                            ? `${recipe.shortages} short`
                            : recipe.availability === 'READY'
                              ? 'Enough stock'
                              : 'No recipe'}
                        </Badge>
                      ) : (
                        <Badge tone="outline">Not costed</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        {recipe ? (
                          <span className="text-[0.64rem] uppercase tracking-[0.12em] text-muted">
                            v{recipe.version} · {recipe.itemCount} items
                          </span>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          icon={recipe ? ChefHat : Plus}
                          onClick={() => setEditing(row)}
                        >
                          {recipe ? 'Edit' : 'Build'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {meta.pages > 1 ? (
        <div className="mt-4 flex items-center justify-between text-[0.68rem] text-muted">
          <span>
            Page {meta.page} of {meta.pages} · {meta.total} cakes
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page <= 1 || loading}
              onClick={() => {
                setPage(meta.page - 1)
                load(meta.page - 1, query)
              }}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page >= meta.pages || loading}
              onClick={() => {
                setPage(meta.page + 1)
                load(meta.page + 1, query)
              }}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <RecipeDialog
          key={`${editing.product.id}-${editing.recipe?.version ?? 'new'}`}
          row={editing}
          ingredients={ingredients}
          canManage={canManage}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      ) : null}
    </Container>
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

function RecipeDialog({ row, ingredients, canManage, onClose, onSaved }) {
  const activeIngredients = ingredients.filter((ingredient) => ingredient.isActive)
  const ingredientById = useMemo(
    () => new Map(activeIngredients.map((ingredient) => [ingredient.id, ingredient])),
    [activeIngredients],
  )
  const [lines, setLines] = useState(() => {
    if (row.recipe?.items?.length) {
      return row.recipe.items.map((item) => ({
        key: item.id,
        ingredientId: item.ingredientId,
        quantity: trimNumber(item.quantity),
        note: item.note ?? '',
      }))
    }
    return [{ key: 'line-1', ingredientId: activeIngredients[0]?.id ?? '', quantity: '', note: '' }]
  })
  const [notes, setNotes] = useState(row.recipe?.notes ?? '')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  // Match the server: sum the exact line values first, then round once.
  const costPaise = Math.round(
    lines.reduce((sum, line) => {
      const ingredient = ingredientById.get(line.ingredientId)
      if (!ingredient || !line.quantity) return sum
      return sum + Number(ingredient.costPerUnitPaise || 0) * Number(line.quantity || 0)
    }, 0),
  )
  const pricePaise = row.product.basePricePaise
  const marginPaise = pricePaise - costPaise
  const marginPercent = pricePaise > 0 ? Math.round((marginPaise / pricePaise) * 100) : 0

  function updateLine(key, field, value) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, [field]: value } : line)),
    )
    if (error) setError('')
  }

  function addLine() {
    const used = new Set(lines.map((line) => line.ingredientId))
    const next = activeIngredients.find((ingredient) => !used.has(ingredient.id))
    setLines((current) => [
      ...current,
      {
        key: `line-${Date.now()}`,
        ingredientId: next?.id ?? '',
        quantity: '',
        note: '',
      },
    ])
  }

  function removeLine(key) {
    setLines((current) => (current.length === 1 ? current : current.filter((line) => line.key !== key)))
  }

  async function submit(event) {
    event.preventDefault()
    const items = []
    for (const line of lines) {
      if (!line.ingredientId) continue
      const ingredient = ingredientById.get(line.ingredientId)
      if (!ingredient) continue
      if (!line.quantity || Number(line.quantity) <= 0) {
        setError(`Enter a quantity for ${ingredient.name}.`)
        return
      }
      if (items.some((item) => item.ingredientId === line.ingredientId)) {
        setError(`${ingredient.name} appears twice. Keep one line per ingredient.`)
        return
      }
      items.push({
        ingredientId: line.ingredientId,
        quantity: Number(line.quantity),
        note: line.note.trim() || undefined,
      })
    }

    if (items.length === 0) {
      setError('Add at least one ingredient to the recipe.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const result = await adminApi.saveRecipe(row.product.id, {
        items,
        notes: notes.trim() || undefined,
      })
      onSaved(result)
    } catch (saveError) {
      setError(saveError?.message || 'The recipe could not be saved.')
    } finally {
      setSubmitting(false)
    }
  }

  async function clearRecipe() {
    setSubmitting(true)
    setError('')
    try {
      const result = await adminApi.clearRecipe(row.product.id)
      onSaved(result)
    } catch (clearError) {
      setError(clearError?.message || 'The recipe could not be removed.')
    } finally {
      setSubmitting(false)
      setConfirmClear(false)
    }
  }

  return (
    <>
      <Dialog
        open
        size="lg"
        onClose={submitting ? () => {} : onClose}
        title={`${row.recipe ? 'Edit' : 'Build'} recipe · ${row.product.name}`}
        description={`Saving creates a new version. Current price ${formatINR(
          pricePaise,
        )}; quantities are per cake sold.`}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {row.recipe && canManage ? (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  disabled={submitting}
                  onClick={() => setConfirmClear(true)}
                >
                  Remove recipe
                </Button>
              ) : null}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
                Cancel
              </Button>
              {canManage ? (
                <Button type="submit" form="recipe-form" size="sm" loading={submitting}>
                  {row.recipe ? 'Save new version' : 'Save recipe'}
                </Button>
              ) : null}
            </div>
          </div>
        }
      >
        <form id="recipe-form" onSubmit={submit} className="px-6 py-6">
          <div className="space-y-3">
            <div className="hidden gap-3 px-1 text-[0.54rem] font-medium uppercase tracking-[0.15em] text-muted sm:grid sm:grid-cols-[minmax(0,1.5fr)_8rem_minmax(0,1fr)_2.25rem]">
              <span>Ingredient</span>
              <span>Quantity</span>
              <span>Line cost</span>
              <span />
            </div>

            {lines.map((line) => {
              const ingredient = ingredientById.get(line.ingredientId)
              const meta = ingredient ? unitInfo(ingredient.unit) : unitInfo('G')
              const lineCost = ingredient
                ? lineCostPaise(ingredient.costPerUnitPaise, line.quantity)
                : 0
              const available = ingredient ? ingredient.onHand : 0

              return (
                <div
                  key={line.key}
                  className="grid gap-3 rounded-md border border-line/70 bg-sand/15 px-3 py-3 sm:grid-cols-[minmax(0,1.5fr)_8rem_minmax(0,1fr)_2.25rem] sm:items-start sm:border-0 sm:bg-transparent sm:px-0 sm:py-0"
                >
                  <div>
                    <label className="sr-only" htmlFor={`line-ingredient-${line.key}`}>
                      Ingredient
                    </label>
                    <Select
                      id={`line-ingredient-${line.key}`}
                      value={line.ingredientId}
                      disabled={!canManage}
                      onChange={(event) => updateLine(line.key, 'ingredientId', event.target.value)}
                    >
                      <option value="">Choose an ingredient</option>
                      {activeIngredients.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name} · {formatINR(option.costPerUnitPaise)}{' '}
                          {unitInfo(option.unit).costLabel}
                        </option>
                      ))}
                    </Select>
                    {ingredient ? (
                      <p className="mt-1 text-[0.62rem] text-muted">
                        {formatQuantity(ingredient.unit, available)} on hand
                        {ingredient.onHand < Number(line.quantity || 0) ? ' · short for one batch' : ''}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label className="sr-only" htmlFor={`line-quantity-${line.key}`}>
                      Quantity in {meta.displayLabel}
                    </label>
                    <div className="relative">
                      <Input
                        id={`line-quantity-${line.key}`}
                        type="number"
                        min="0"
                        step="0.001"
                        value={line.quantity}
                        disabled={!canManage}
                        onChange={(event) => updateLine(line.key, 'quantity', event.target.value)}
                        placeholder="0.2"
                        className="pr-10"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.62rem] uppercase tracking-[0.1em] text-muted">
                        {meta.displayLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:block">
                    <span className="text-[0.62rem] uppercase tracking-[0.12em] text-muted sm:hidden">
                      Line cost
                    </span>
                    <p className="text-[0.8rem] tabular-nums text-ink">{formatINR(lineCost)}</p>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      disabled={!canManage || lines.length === 1}
                      aria-label="Remove ingredient line"
                      className="flex size-9 items-center justify-center rounded-full border border-line text-muted transition-colors hover:border-danger/40 hover:text-danger disabled:pointer-events-none disabled:opacity-35"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {canManage ? (
            <Button
              variant="outline"
              size="sm"
              icon={Plus}
              className="mt-4"
              onClick={addLine}
              disabled={lines.length >= activeIngredients.length}
            >
              Add ingredient
            </Button>
          ) : null}

          <div className="mt-6 rounded-md border border-line/70 bg-sand/25 px-4 py-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Summary label="Food cost" value={formatINR(costPaise)} />
              <Summary label="Price" value={formatINR(pricePaise)} />
              <Summary
                label="Margin"
                value={`${formatINR(marginPaise)} · ${marginPercent}%`}
                tone={marginPaise < 0 ? 'danger' : 'ink'}
              />
              <Summary label="Lines" value={String(lines.filter((line) => line.ingredientId).length)} />
            </div>
            {marginPaise < 0 ? (
              <p className="mt-3 flex items-center gap-2 text-[0.68rem] text-danger">
                <TrendingDown className="size-3.5" aria-hidden="true" />
                Ingredients cost more than the cake price. Review the price or the recipe.
              </p>
            ) : null}
          </div>

          <div className="mt-5">
            <Field label="Recipe notes" htmlFor="recipe-notes" optional>
              <Textarea
                id="recipe-notes"
                rows={3}
                value={notes}
                disabled={!canManage}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Base recipe for the 1 kg cake, decoration notes…"
              />
            </Field>
          </div>

          {row.recipe ? (
            <p className="mt-4 text-[0.66rem] leading-relaxed text-muted">
              Current version v{row.recipe.version}. Saving keeps the old version in history and
              creates v{row.recipe.version + 1}.
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="mt-4 text-[0.74rem] text-danger">
              {error}
            </p>
          ) : null}
        </form>
      </Dialog>

      {confirmClear ? (
        <Dialog
          open
          size="sm"
          onClose={() => setConfirmClear(false)}
          title="Remove this recipe?"
          description="The cake stays in the catalogue but stops deducting stock and loses its food-cost estimate. Older versions stay in history."
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
                Keep recipe
              </Button>
              <Button size="sm" loading={submitting} onClick={clearRecipe}>
                Remove recipe
              </Button>
            </div>
          }
        >
          <div className="px-6 py-6 text-[0.8rem] leading-relaxed text-muted">
            {row.product.name} will move back to{' '}
            <span className="font-medium text-ink">not costed</span> until a new recipe is saved.
          </div>
        </Dialog>
      ) : null}
    </>
  )
}

function Summary({ label, value, tone = 'ink' }) {
  return (
    <div>
      <p className="text-[0.54rem] font-medium uppercase tracking-[0.14em] text-muted">{label}</p>
      <p
        className={cn(
          'mt-1 text-[0.82rem] font-medium tabular-nums',
          tone === 'danger' ? 'text-danger' : 'text-ink',
        )}
      >
        {value}
      </p>
    </div>
  )
}
