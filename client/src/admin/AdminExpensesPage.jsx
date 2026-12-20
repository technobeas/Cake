import { useCallback, useEffect, useState } from 'react'
import {
  CalendarRange,
  IndianRupee,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  TrendingUp,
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
import { monthStartISO, todayISO } from './lib/inventory'

function toPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

function toRupees(paise) {
  return String(Number((Number(paise || 0) / 100).toFixed(2)))
}

function formatDate(iso) {
  if (!iso) return '—'
  return new Date(`${iso}T00:00:00.000Z`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function AdminExpensesPage() {
  const { can } = useAdminAuth()
  const canManage = can('expenses.manage')
  const [range, setRange] = useState({ from: monthStartISO(), to: todayISO() })
  const [draftRange, setDraftRange] = useState(range)
  const [expenses, setExpenses] = useState([])
  const [categories, setCategories] = useState([])
  const [totals, setTotals] = useState({ amountPaise: 0, count: 0, byCategory: [] })
  const [summary, setSummary] = useState(null)
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [filters, setFilters] = useState({ categoryId: '', q: '' })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [editing, setEditing] = useState(null)

  const load = useCallback(
    async (nextPage = page, nextFilters = filters, nextRange = range) => {
      setLoading(true)
      setError('')
      try {
        const [list, profitability] = await Promise.all([
          adminApi.listExpenses({
            ...nextRange,
            page: nextPage,
            limit: 25,
            categoryId: nextFilters.categoryId || undefined,
            q: nextFilters.q.trim() || undefined,
          }),
          adminApi.getProfitability(nextRange),
        ])
        setExpenses(list.expenses)
        setCategories(list.categories)
        setTotals(list.totals)
        setMeta(list.meta)
        setSummary(profitability)
      } catch (loadError) {
        setError(loadError?.message || 'Expenses could not be loaded.')
      } finally {
        setLoading(false)
      }
    },
    [page, filters, range],
  )

  useEffect(() => {
    load(1, { categoryId: '', q: '' }, range)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyRange(event) {
    event.preventDefault()
    if (!draftRange.from || !draftRange.to || draftRange.from > draftRange.to) {
      setError('Choose a valid date range: the start must be on or before the end.')
      return
    }
    setRange(draftRange)
    setPage(1)
    load(1, filters, draftRange)
  }

  function handleSaved(expense, created) {
    setFeedback(
      created
        ? `${formatINR(expense.amountPaise)} recorded under ${expense.category?.name}.`
        : 'The expense was updated.',
    )
    setEditing(null)
    load(page, filters, range)
  }

  const topCategories = totals.byCategory ?? []
  const maxCategory = topCategories[0]?.amountPaise ?? 0

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Expenses
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Record rent, packaging, utilities and the rest, then read an estimated operating profit
            beside the sales and ingredient costs it is built from.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            loading={loading}
            onClick={() => load(page, filters, range)}
          >
            Refresh
          </Button>
          {canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setEditing({ expense: null })}>
              Add expense
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Expense saved">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Expenses unavailable">
          {error}
        </Notice>
      ) : null}

      <form
        onSubmit={applyRange}
        className="mt-7 rounded-md border border-line/75 bg-paper p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-[12rem_12rem_minmax(0,1fr)_auto] sm:items-end">
          <Field label="From" htmlFor="expense-from">
            <Input
              id="expense-from"
              type="date"
              value={draftRange.from}
              max={draftRange.to || undefined}
              onChange={(event) =>
                setDraftRange((current) => ({ ...current, from: event.target.value }))
              }
            />
          </Field>
          <Field label="To" htmlFor="expense-to">
            <Input
              id="expense-to"
              type="date"
              value={draftRange.to}
              min={draftRange.from || undefined}
              onChange={(event) =>
                setDraftRange((current) => ({ ...current, to: event.target.value }))
              }
            />
          </Field>
          <Field label="Category" htmlFor="expense-filter-category">
            <Select
              id="expense-filter-category"
              value={filters.categoryId}
              onChange={(event) => {
                const next = { ...filters, categoryId: event.target.value }
                setFilters(next)
                setPage(1)
                load(1, next, range)
              }}
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="outline" size="sm" icon={CalendarRange} loading={loading}>
            Apply
          </Button>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Search vendor or note" htmlFor="expense-search" className="flex-1">
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="expense-search"
                type="search"
                value={filters.q}
                onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))}
                placeholder="MSEDCL, packaging, Instagram…"
                className="pl-10"
              />
            </span>
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = { categoryId: '', q: '' }
              setFilters(next)
              setPage(1)
              load(1, next, range)
            }}
          >
            Clear filters
          </Button>
        </div>

        <p className="mt-3 text-[0.64rem] text-muted">
          Showing {formatDate(range.from)} – {formatDate(range.to)}.
        </p>
      </form>

      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Net sales"
          value={formatINR(summary?.salesPaise ?? 0)}
          hint={`${summary?.orderCount ?? 0} orders placed in range`}
        />
        <Stat
          label="Recorded expenses"
          value={formatINR(summary?.expensesPaise ?? 0)}
          hint="Rent, utilities, packaging…"
        />
        <Stat
          label="Ingredient cost"
          value={formatINR((summary?.ingredientCostPaise ?? 0) + (summary?.wastageCostPaise ?? 0))}
          hint={
            summary?.wastageCostPaise
              ? `Includes ${formatINR(summary.wastageCostPaise)} wastage`
              : 'From stock consumption'
          }
        />
        <Stat
          label="Estimated profit"
          value={formatINR(summary?.estimatedProfitPaise ?? 0)}
          hint={`${summary?.marginPercent ?? 0}% of net sales`}
          tone={(summary?.estimatedProfitPaise ?? 0) < 0 ? 'danger' : 'success'}
        />
      </dl>

      <p className="mt-3 text-[0.66rem] leading-relaxed text-muted">
        {summary?.note ??
          'Estimated operating profit uses recorded sales, stock consumption and expenses. It is not an audited accounting figure.'}
      </p>

      {topCategories.length > 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper px-5 py-5">
          <div className="flex items-center justify-between gap-4">
            <p className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
              Where the money went
            </p>
            <span className="text-[0.66rem] tabular-nums text-muted">
              {formatINR(totals.amountPaise)} total
            </span>
          </div>
          <ul className="mt-4 space-y-2.5">
            {topCategories.map((category) => (
              <li key={category.categoryId}>
                <div className="flex items-baseline justify-between gap-3 text-[0.72rem]">
                  <span className="text-ink">{category.name}</span>
                  <span className="tabular-nums text-muted">{formatINR(category.amountPaise)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand">
                  <div
                    className="h-full rounded-full bg-brand/70"
                    style={{
                      width: `${maxCategory > 0 ? Math.max(4, (category.amountPaise / maxCategory) * 100) : 0}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {loading ? (
        <div className="flex min-h-56 items-center justify-center">
          <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Reading the books
          </div>
        </div>
      ) : expenses.length === 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={Receipt}
            title="No expenses in this range"
            description="Record the rent, utilities, packaging and marketing bills for this period. Categories are ready to use."
            action={
              canManage ? (
                <Button icon={Plus} onClick={() => setEditing({ expense: null })}>
                  Add the first expense
                </Button>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-md border border-line/75 bg-paper">
          <table className="w-full min-w-[44rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-line/70 bg-sand/25">
                <Th>Date</Th>
                <Th>Category</Th>
                <Th>Vendor &amp; note</Th>
                <Th className="text-right">Amount</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <tr key={expense.id} className="border-b border-line/45 last:border-0">
                  <td className="px-4 py-3.5 text-[0.76rem] tabular-nums text-muted">
                    {formatDate(expense.spentOn)}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone="sand">{expense.category?.name ?? 'Uncategorised'}</Badge>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-[0.8rem] text-ink">{expense.vendor || '—'}</p>
                    {expense.note ? (
                      <p className="mt-0.5 text-[0.66rem] leading-relaxed text-muted">{expense.note}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3.5 text-right text-[0.82rem] tabular-nums text-ink">
                    {formatINR(expense.amountPaise)}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex justify-end">
                      {canManage ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Pencil}
                          onClick={() => setEditing({ expense })}
                        >
                          Edit
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta.pages > 1 ? (
        <div className="mt-4 flex items-center justify-between text-[0.68rem] text-muted">
          <span>
            Page {meta.page} of {meta.pages} · {meta.total} expenses
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page <= 1 || loading}
              onClick={() => {
                setPage(meta.page - 1)
                load(meta.page - 1, filters, range)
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
                load(meta.page + 1, filters, range)
              }}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-8 flex items-start gap-3 rounded-md border border-line/70 bg-sand/25 px-5 py-4">
        <TrendingUp className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
        <p className="text-[0.7rem] leading-relaxed text-muted">
          Ingredient cost comes from stock movements dated in this range, valued at each batch
          purchase. That means a busy preparation week can show its cost before the matching
          sales are complete. Use the range controls to compare like for like.
        </p>
      </div>

      {editing ? (
        <ExpenseDialog
          key={editing.expense?.id ?? 'new-expense'}
          expense={editing.expense}
          categories={categories}
          defaultDate={range.to}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      ) : null}
    </Container>
  )
}

function Stat({ label, value, hint, tone = 'ink' }) {
  return (
    <div className="rounded-md border border-line/70 bg-paper px-4 py-4">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</dt>
      <dd
        className={cn(
          'mt-2 font-display text-2xl leading-none tabular-nums',
          tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : 'text-ink',
        )}
      >
        {value}
      </dd>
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

function ExpenseDialog({ expense, categories, defaultDate, onClose, onSaved }) {
  const isEditing = Boolean(expense)
  const [form, setForm] = useState({
    categoryId: expense?.categoryId ?? categories[0]?.id ?? '',
    amountRupees: expense ? toRupees(expense.amountPaise) : '',
    spentOn: expense?.spentOn ?? defaultDate ?? todayISO(),
    vendor: expense?.vendor ?? '',
    note: expense?.note ?? '',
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
    if (!form.categoryId) next.categoryId = 'Choose a category.'
    if (!form.amountRupees || Number(form.amountRupees) <= 0) {
      next.amountRupees = 'Enter an amount greater than zero.'
    }
    if (!form.spentOn) next.spentOn = 'Choose the date the expense was paid.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    setSaveError('')
    const payload = {
      categoryId: form.categoryId,
      amountPaise: toPaise(form.amountRupees),
      spentOn: form.spentOn,
      vendor: form.vendor.trim() || undefined,
      note: form.note.trim() || undefined,
    }

    try {
      const saved = isEditing
        ? await adminApi.updateExpense(expense.id, payload)
        : await adminApi.createExpense(payload)
      onSaved(saved, !isEditing)
    } catch (error) {
      setSaveError(error?.message || 'The expense could not be saved.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      size="sm"
      onClose={submitting ? () => {} : onClose}
      title={isEditing ? 'Edit expense' : 'Record an expense'}
      description="Keep it simple: what it was for, who was paid and how much left the studio."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="expense-form" size="sm" icon={IndianRupee} loading={submitting}>
            {isEditing ? 'Save expense' : 'Record expense'}
          </Button>
        </div>
      }
    >
      <form id="expense-form" onSubmit={submit} className="px-6 py-6">
        <div className="grid gap-5">
          <Field
            label="Category"
            htmlFor="expense-category"
            required
            error={errors.categoryId}
            errorId="expense-category-error"
          >
            <Select
              id="expense-category"
              value={form.categoryId}
              onChange={(event) => update('categoryId', event.target.value)}
            >
              {categories.length === 0 ? <option value="">No categories yet</option> : null}
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Amount (₹)"
              htmlFor="expense-amount"
              required
              error={errors.amountRupees}
              errorId="expense-amount-error"
            >
              <Input
                id="expense-amount"
                type="number"
                min="0"
                step="0.01"
                value={form.amountRupees}
                onChange={(event) => update('amountRupees', event.target.value)}
                placeholder="4500"
              />
            </Field>

            <Field
              label="Paid on"
              htmlFor="expense-date"
              required
              error={errors.spentOn}
              errorId="expense-date-error"
            >
              <Input
                id="expense-date"
                type="date"
                value={form.spentOn}
                onChange={(event) => update('spentOn', event.target.value)}
              />
            </Field>
          </div>

          <Field label="Vendor" htmlFor="expense-vendor" optional>
            <Input
              id="expense-vendor"
              value={form.vendor}
              onChange={(event) => update('vendor', event.target.value)}
              placeholder="MSEDCL, Pune Bake Supply…"
            />
          </Field>

          <Field label="Note" htmlFor="expense-note" optional>
            <Textarea
              id="expense-note"
              rows={3}
              value={form.note}
              onChange={(event) => update('note', event.target.value)}
              placeholder="Invoice number, what it covered…"
            />
          </Field>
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
