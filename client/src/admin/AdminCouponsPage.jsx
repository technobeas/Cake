import { useCallback, useEffect, useState } from 'react'
import {
  BarChart3,
  Gift,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Ticket,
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
import { formatShortDate } from '../design-system/utilities/dates'
import { formatINR } from '../design-system/utilities/money'
import { orderStatusMeta } from '../storefront/lib/status'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const EMPTY_FILTERS = { q: '', status: 'ALL' }
const PAGE_SIZE = 25

const STATUS_META = {
  ACTIVE: { label: 'Active', tone: 'success' },
  SCHEDULED: { label: 'Scheduled', tone: 'info' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  EXHAUSTED: { label: 'Fully redeemed', tone: 'warning' },
  INACTIVE: { label: 'Paused', tone: 'outline' },
}

const ORDER_STATUS_EXTRA = {
  AWAITING_BALANCE: { label: 'Awaiting balance', tone: 'warning' },
  ON_HOLD: { label: 'On hold', tone: 'neutral' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
}

function toPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

function toRupees(paise) {
  return String(Number((Number(paise || 0) / 100).toFixed(2)))
}

function formatDateOnly(iso) {
  if (!iso) return '—'
  const [year, month, day] = String(iso).split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return formatShortDate(date)
}

function statusMeta(status) {
  return STATUS_META[status] ?? STATUS_META.INACTIVE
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

function Stat({ label, value, hint, tone = 'ink' }) {
  return (
    <div className="rounded-md border border-line/70 bg-paper px-4 py-4">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</dt>
      <dd
        className={cn(
          'mt-2 font-display text-2xl leading-none tabular-nums',
          tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-ink',
        )}
      >
        {value}
      </dd>
      <dd className="mt-2 text-[0.64rem] text-muted">{hint}</dd>
    </div>
  )
}

export function AdminCouponsPage() {
  const { can } = useAdminAuth()
  const canManage = can('coupons.manage')
  const [coupons, setCoupons] = useState([])
  const [summary, setSummary] = useState(null)
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [options, setOptions] = useState({ categories: [], products: [] })
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [editing, setEditing] = useState(null)
  const [reporting, setReporting] = useState(null)
  const [savingId, setSavingId] = useState(null)

  const load = useCallback(
    async (nextPage = page, nextFilters = filters) => {
      setLoading(true)
      setError('')
      try {
        const [list, couponOptions] = await Promise.all([
          adminApi.listCoupons({
            q: nextFilters.q.trim() || undefined,
            status: nextFilters.status,
            page: nextPage,
            limit: PAGE_SIZE,
          }),
          adminApi.getCouponOptions(),
        ])
        setCoupons(list.coupons)
        setSummary(list.summary)
        setMeta(list.meta)
        setOptions(couponOptions)
      } catch (loadError) {
        setError(loadError?.message || 'Coupons could not be loaded.')
      } finally {
        setLoading(false)
      }
    },
    [page, filters],
  )

  useEffect(() => {
    load(1, EMPTY_FILTERS)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyFilters(next = filters, nextPage = 1) {
    setFilters(next)
    setPage(nextPage)
    load(nextPage, next)
  }

  function submitSearch(event) {
    event.preventDefault()
    applyFilters({ ...filters, q: search }, 1)
  }

  async function toggleActive(coupon) {
    setSavingId(coupon.id)
    setError('')
    try {
      const saved = await adminApi.updateCoupon(coupon.id, { isActive: !coupon.isActive })
      setFeedback(`${saved.code} is now ${saved.isActive ? 'active' : 'paused'}.`)
      await load(page, filters)
    } catch (saveError) {
      setError(saveError?.message || 'The coupon could not be updated.')
    } finally {
      setSavingId(null)
    }
  }

  function handleSaved(coupon, created) {
    setEditing(null)
    setFeedback(
      created ? `${coupon.code} is ready to use.` : `${coupon.code} was updated.`,
    )
    load(page, filters)
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Coupons
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Offers customers can trust: the rules are checked on the server, once when the bag is
            priced and again when the order is placed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            loading={loading}
            onClick={() => load(page, filters)}
          >
            Refresh
          </Button>
          {canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setEditing({ coupon: null })}>
              New coupon
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Coupon saved">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Coupons unavailable">
          {error}
        </Notice>
      ) : null}

      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Active offers"
          value={summary?.active ?? 0}
          hint={`${summary?.scheduled ?? 0} scheduled · ${summary?.expired ?? 0} expired`}
          tone="success"
        />
        <Stat
          label="Redemptions"
          value={summary?.redemptions ?? 0}
          hint={
            summary?.cancelledRedemptions
              ? `${summary.cancelledRedemptions} cancelled order${summary.cancelledRedemptions === 1 ? '' : 's'}`
              : 'Orders placed with a code'
          }
        />
        <Stat
          label="Discount given"
          value={formatINR(summary?.discountGivenPaise ?? 0)}
          hint="Excludes cancelled orders"
          tone="warning"
        />
        <Stat
          label="Customers reached"
          value={summary?.uniqueCustomers ?? 0}
          hint="Distinct customers who redeemed"
        />
      </dl>

      <form
        onSubmit={submitSearch}
        className="mt-6 rounded-md border border-line/75 bg-paper p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_13rem_auto] sm:items-end">
          <Field label="Search" htmlFor="coupon-search">
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="coupon-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Code, name or description"
                className="pl-10"
              />
            </span>
          </Field>
          <Field label="Status" htmlFor="coupon-status">
            <Select
              id="coupon-status"
              value={filters.status}
              onChange={(event) => applyFilters({ ...filters, status: event.target.value }, 1)}
            >
              <option value="ALL">All coupons</option>
              <option value="ACTIVE">Active</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="EXPIRED">Expired</option>
              <option value="EXHAUSTED">Fully redeemed</option>
              <option value="INACTIVE">Paused</option>
            </Select>
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="outline" size="sm" loading={loading}>
              Apply
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('')
                applyFilters(EMPTY_FILTERS, 1)
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      </form>

      {loading && coupons.length === 0 ? (
        <div className="mt-8 flex min-h-48 items-center justify-center">
          <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Reading the offer book
          </div>
        </div>
      ) : coupons.length === 0 ? (
        <div className="mt-5 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={Ticket}
            title={filters.q || filters.status !== 'ALL' ? 'No coupons here' : 'No coupons yet'}
            description={
              filters.q || filters.status !== 'ALL'
                ? 'Try another search or clear the status filter.'
                : 'Create a welcome offer, a birthday treat or a quiet weekday promotion.'
            }
            action={
              canManage ? (
                <Button icon={Plus} onClick={() => setEditing({ coupon: null })}>
                  Create the first coupon
                </Button>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-md border border-line/75 bg-paper">
          <table className="w-full min-w-[50rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-line/70 bg-sand/25">
                <Th>Coupon</Th>
                <Th>Offer</Th>
                <Th>Used</Th>
                <Th>Window</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {coupons.map((coupon) => {
                const status = statusMeta(coupon.status)
                return (
                  <tr key={coupon.id} className="border-b border-line/45 last:border-0">
                    <td className="px-4 py-3.5">
                      <p className="text-[0.78rem] font-medium tracking-[0.06em] text-ink">
                        {coupon.code}
                      </p>
                      <p className="mt-0.5 text-[0.68rem] text-ink/75">{coupon.label}</p>
                      {coupon.description ? (
                        <p className="mt-0.5 line-clamp-1 max-w-[15rem] text-[0.62rem] text-muted">
                          {coupon.description}
                        </p>
                      ) : null}
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {coupon.birthdayOnly ? <Badge tone="champagne">Birthday</Badge> : null}
                        {coupon.firstOrderOnly ? <Badge tone="outline">First order</Badge> : null}
                        {coupon.newCustomerOnly ? <Badge tone="outline">New customer</Badge> : null}
                        {coupon.restricted ? <Badge tone="outline">Selected cakes</Badge> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[0.75rem] text-ink">
                      {coupon.offer}
                      <span className="mt-0.5 block text-[0.64rem] text-muted">
                        {coupon.minOrderPaise > 0
                          ? `Minimum ${formatINR(coupon.minOrderPaise)}`
                          : 'No minimum'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-[0.74rem] tabular-nums text-ink">
                        {coupon.usedCount}
                        {coupon.usageLimit != null ? ` / ${coupon.usageLimit}` : ''}
                      </p>
                      <p className="mt-0.5 text-[0.62rem] text-muted">
                        {coupon.perCustomerLimit != null
                          ? `${coupon.perCustomerLimit} per customer`
                          : 'No per-customer limit'}
                      </p>
                      {coupon.usageLimit != null ? (
                        <div className="mt-1.5 h-1 w-16 overflow-hidden rounded-full bg-sand">
                          <div
                            className="h-full rounded-full bg-brand/70"
                            style={{
                              width: `${Math.min(100, (coupon.usedCount / coupon.usageLimit) * 100)}%`,
                            }}
                          />
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 text-[0.68rem] leading-relaxed text-muted">
                      {coupon.startsAt || coupon.endsAt ? (
                        <>
                          <span className="block">{formatDateOnly(coupon.startsAt)}</span>
                          <span className="block">to {formatDateOnly(coupon.endsAt)}</span>
                        </>
                      ) : (
                        'Always on'
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={BarChart3}
                          aria-label={`View ${coupon.code} report`}
                          title="Redemption report"
                          onClick={() => setReporting(coupon)}
                        />
                        {canManage ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Pencil}
                              aria-label={`Edit ${coupon.code}`}
                              title="Edit coupon"
                              onClick={() => setEditing({ coupon })}
                            />
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={savingId === coupon.id}
                              onClick={() => toggleActive(coupon)}
                            >
                              {coupon.isActive ? 'Pause' : 'Activate'}
                            </Button>
                          </>
                        ) : null}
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
            Page {meta.page} of {meta.pages} · {meta.total} coupons
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page <= 1 || loading}
              onClick={() => {
                const next = page - 1
                setPage(next)
                load(next, filters)
              }}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={meta.page >= meta.pages || loading}
              onClick={() => {
                const next = page + 1
                setPage(next)
                load(next, filters)
              }}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <CouponDialog
          key={editing.coupon?.id ?? 'new-coupon'}
          coupon={editing.coupon}
          options={options}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      ) : null}

      {reporting ? (
        <CouponReportDialog coupon={reporting} onClose={() => setReporting(null)} />
      ) : null}
    </Container>
  )
}

function ToggleRow({ title, description, checked, onChange, disabled }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-md border border-line/70 px-3.5 py-3">
      <div>
        <p className="text-[0.74rem] text-ink">{title}</p>
        <p className="mt-0.5 text-[0.62rem] leading-relaxed text-muted">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  )
}

function CouponDialog({ coupon, options, onClose, onSaved }) {
  const isEditing = Boolean(coupon)
  const [form, setForm] = useState({
    code: coupon?.code ?? '',
    label: coupon?.label ?? '',
    description: coupon?.description ?? '',
    type: coupon?.type ?? 'PERCENT',
    value:
      coupon?.type === 'PERCENT'
        ? String(coupon.value)
        : coupon
          ? toRupees(coupon.value)
          : '',
    minOrderRupees: coupon ? toRupees(coupon.minOrderPaise) : '0',
    maxDiscountRupees:
      coupon?.type === 'PERCENT' && coupon.maxDiscountPaise
        ? toRupees(coupon.maxDiscountPaise)
        : '',
    usageLimit: coupon?.usageLimit != null ? String(coupon.usageLimit) : '',
    perCustomerLimit: coupon?.perCustomerLimit != null ? String(coupon.perCustomerLimit) : '1',
    startsAt: coupon?.startsAt ?? '',
    endsAt: coupon?.endsAt ?? '',
    isActive: coupon?.isActive ?? true,
    firstOrderOnly: coupon?.firstOrderOnly ?? false,
    newCustomerOnly: coupon?.newCustomerOnly ?? false,
    birthdayOnly: coupon?.birthdayOnly ?? false,
    eligibleCategoryIds: coupon?.eligibleCategoryIds ?? [],
    eligibleProductIds: coupon?.eligibleProductIds ?? [],
  })
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
    if (saveError) setSaveError('')
  }

  function toggleEligibility(kind, id, checked) {
    update(
      kind,
      checked
        ? [...form[kind], id]
        : form[kind].filter((current) => current !== id),
    )
  }

  function submit(event) {
    event.preventDefault()
    const next = {}
    if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(form.code.trim().toUpperCase())) {
      next.code = 'Use 3–40 letters, numbers, hyphens or underscores.'
    }
    if (form.label.trim().length < 2) next.label = 'Give the offer a short name.'
    const numericValue = Number(form.value)
    if (!form.value || !Number.isFinite(numericValue) || numericValue <= 0) {
      next.value = 'Enter a value greater than zero.'
    } else if (form.type === 'PERCENT' && numericValue > 100) {
      next.value = 'A percentage cannot exceed 100.'
    }
    if (form.startsAt && form.endsAt && form.startsAt > form.endsAt) {
      next.endsAt = 'The end date must be on or after the start date.'
    }
    if (form.usageLimit && (!Number.isInteger(Number(form.usageLimit)) || Number(form.usageLimit) < 1)) {
      next.usageLimit = 'Enter a whole number, or leave blank for no limit.'
    }
    if (
      form.perCustomerLimit &&
      (!Number.isInteger(Number(form.perCustomerLimit)) || Number(form.perCustomerLimit) < 1)
    ) {
      next.perCustomerLimit = 'Enter a whole number, or leave blank for no limit.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    setSaveError('')
    const payload = {
      code: form.code.trim().toUpperCase(),
      label: form.label.trim(),
      description: form.description.trim(),
      type: form.type,
      value: form.type === 'PERCENT' ? Number(form.value) : toPaise(form.value),
      minOrderPaise: toPaise(form.minOrderRupees || 0),
      maxDiscountPaise:
        form.type === 'PERCENT' && form.maxDiscountRupees
          ? toPaise(form.maxDiscountRupees)
          : null,
      usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
      perCustomerLimit: form.perCustomerLimit ? Number(form.perCustomerLimit) : null,
      startsAt: form.startsAt || null,
      endsAt: form.endsAt || null,
      isActive: form.isActive,
      firstOrderOnly: form.firstOrderOnly,
      newCustomerOnly: form.newCustomerOnly,
      birthdayOnly: form.birthdayOnly,
      eligibleCategoryIds: form.eligibleCategoryIds,
      eligibleProductIds: form.eligibleProductIds,
    }

    const request = isEditing
      ? adminApi.updateCoupon(coupon.id, payload)
      : adminApi.createCoupon(payload)

    request
      .then((saved) => onSaved(saved, !isEditing))
      .catch((error) => setSaveError(error?.message || 'The coupon could not be saved.'))
      .finally(() => setSubmitting(false))
  }

  const categoryName = new Map(options.categories.map((category) => [category.id, category.name]))

  return (
    <Dialog
      open
      size="lg"
      onClose={submitting ? () => {} : onClose}
      title={isEditing ? `Edit ${coupon.code}` : 'Create a coupon'}
      description="Set the offer, who can use it and when it runs. Checkout enforces every rule again server-side."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="coupon-form"
            size="sm"
            icon={Ticket}
            loading={submitting}
          >
            {isEditing ? 'Save coupon' : 'Create coupon'}
          </Button>
        </div>
      }
    >
      <form id="coupon-form" onSubmit={submit} className="space-y-7 px-6 py-6">
        <section>
          <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-ink">
            The offer
          </h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Field
              label="Code"
              htmlFor="coupon-code"
              required
              error={errors.code}
              errorId="coupon-code-error"
            >
              <Input
                id="coupon-code"
                value={form.code}
                onChange={(event) => update('code', event.target.value.toUpperCase())}
                placeholder="WEEKDAY10"
                className="uppercase tracking-[0.08em]"
                maxLength={40}
              />
            </Field>
            <Field
              label="Name"
              htmlFor="coupon-label"
              required
              error={errors.label}
              errorId="coupon-label-error"
            >
              <Input
                id="coupon-label"
                value={form.label}
                onChange={(event) => update('label', event.target.value)}
                placeholder="Weekday treat"
                maxLength={80}
              />
            </Field>
          </div>

          <Field label="Description" htmlFor="coupon-description" optional className="mt-4">
            <Textarea
              id="coupon-description"
              rows={2}
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              placeholder="A quiet note for the offer, shown to the team."
              maxLength={300}
            />
          </Field>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Type" htmlFor="coupon-type">
              <Select
                id="coupon-type"
                value={form.type}
                onChange={(event) => {
                  update('type', event.target.value)
                  update('value', '')
                }}
              >
                <option value="PERCENT">Percentage</option>
                <option value="FIXED">Fixed amount</option>
              </Select>
            </Field>
            <Field
              label={form.type === 'PERCENT' ? 'Value (%)' : 'Value (₹)'}
              htmlFor="coupon-value"
              required
              error={errors.value}
              errorId="coupon-value-error"
            >
              <Input
                id="coupon-value"
                type="number"
                min="0"
                step={form.type === 'PERCENT' ? '1' : '0.01'}
                value={form.value}
                onChange={(event) => update('value', event.target.value)}
                placeholder={form.type === 'PERCENT' ? '10' : '200'}
              />
            </Field>
            <Field label="Minimum order (₹)" htmlFor="coupon-minimum">
              <Input
                id="coupon-minimum"
                type="number"
                min="0"
                step="0.01"
                value={form.minOrderRupees}
                onChange={(event) => update('minOrderRupees', event.target.value)}
                placeholder="0"
              />
            </Field>
            <Field
              label="Max discount (₹)"
              htmlFor="coupon-max"
              optional
              hint={form.type === 'PERCENT' ? 'Caps a percentage offer.' : 'Fixed offers are not capped.'}
            >
              <Input
                id="coupon-max"
                type="number"
                min="0"
                step="0.01"
                value={form.maxDiscountRupees}
                onChange={(event) => update('maxDiscountRupees', event.target.value)}
                placeholder="500"
                disabled={form.type !== 'PERCENT'}
              />
            </Field>
          </div>
        </section>

        <section>
          <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-ink">
            Limits &amp; window
          </h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field
              label="Total uses"
              htmlFor="coupon-usage"
              optional
              hint="Blank means unlimited."
              error={errors.usageLimit}
              errorId="coupon-usage-error"
            >
              <Input
                id="coupon-usage"
                type="number"
                min="1"
                step="1"
                value={form.usageLimit}
                onChange={(event) => update('usageLimit', event.target.value)}
                placeholder="100"
              />
            </Field>
            <Field
              label="Per customer"
              htmlFor="coupon-per-customer"
              optional
              hint="Blank means unlimited."
              error={errors.perCustomerLimit}
              errorId="coupon-per-customer-error"
            >
              <Input
                id="coupon-per-customer"
                type="number"
                min="1"
                step="1"
                value={form.perCustomerLimit}
                onChange={(event) => update('perCustomerLimit', event.target.value)}
                placeholder="1"
              />
            </Field>
            <Field
              label="Starts"
              htmlFor="coupon-starts"
              optional
              hint="From the start of this day."
            >
              <Input
                id="coupon-starts"
                type="date"
                value={form.startsAt}
                onChange={(event) => update('startsAt', event.target.value)}
                max={form.endsAt || undefined}
              />
            </Field>
            <Field
              label="Ends"
              htmlFor="coupon-ends"
              optional
              hint="Through the end of this day."
              error={errors.endsAt}
              errorId="coupon-ends-error"
            >
              <Input
                id="coupon-ends"
                type="date"
                value={form.endsAt}
                onChange={(event) => update('endsAt', event.target.value)}
                min={form.startsAt || undefined}
              />
            </Field>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4 rounded-md border border-line/70 px-3.5 py-3">
            <div>
              <p className="text-[0.74rem] text-ink">Available at checkout</p>
              <p className="mt-0.5 text-[0.62rem] text-muted">
                Pausing keeps the history and stops new redemptions.
              </p>
            </div>
            <Toggle
              checked={form.isActive}
              onChange={(value) => update('isActive', value)}
              label="Coupon is active"
            />
          </div>
        </section>

        <section>
          <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-ink">
            Who can use it
          </h3>
          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <ToggleRow
              title="Birthday only"
              description="Requires a signed-in customer whose birthday is today."
              checked={form.birthdayOnly}
              onChange={(value) => update('birthdayOnly', value)}
            />
            <ToggleRow
              title="First order only"
              description="The customer must have no earlier orders."
              checked={form.firstOrderOnly}
              onChange={(value) => update('firstOrderOnly', value)}
            />
            <ToggleRow
              title="New customers"
              description="Accounts created in the last 30 days."
              checked={form.newCustomerOnly}
              onChange={(value) => update('newCustomerOnly', value)}
            />
          </div>
        </section>

        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-ink">
              What it applies to
            </h3>
            <p className="text-[0.62rem] text-muted">
              No selection means the whole cake order. The discount only counts eligible cakes.
            </p>
          </div>

          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-line/70">
              <p className="border-b border-line/60 px-3.5 py-2 text-[0.6rem] font-medium uppercase tracking-[0.13em] text-muted">
                Categories ({form.eligibleCategoryIds.length})
              </p>
              <div className="max-h-44 overflow-y-auto px-3.5 py-2">
                {options.categories.length === 0 ? (
                  <p className="py-2 text-[0.7rem] text-muted">No active categories.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {options.categories.map((category) => (
                      <li key={category.id}>
                        <label className="flex items-center gap-2 text-[0.72rem] text-ink">
                          <input
                            type="checkbox"
                            className="size-4 accent-brand"
                            checked={form.eligibleCategoryIds.includes(category.id)}
                            onChange={(event) =>
                              toggleEligibility(
                                'eligibleCategoryIds',
                                category.id,
                                event.target.checked,
                              )
                            }
                          />
                          {category.name}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="rounded-md border border-line/70">
              <p className="border-b border-line/60 px-3.5 py-2 text-[0.6rem] font-medium uppercase tracking-[0.13em] text-muted">
                Products ({form.eligibleProductIds.length})
              </p>
              <div className="max-h-44 overflow-y-auto px-3.5 py-2">
                {options.products.length === 0 ? (
                  <p className="py-2 text-[0.7rem] text-muted">No active products.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {options.products.map((product) => (
                      <li key={product.id}>
                        <label className="flex items-start gap-2 text-[0.72rem] text-ink">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-4 accent-brand"
                            checked={form.eligibleProductIds.includes(product.id)}
                            onChange={(event) =>
                              toggleEligibility(
                                'eligibleProductIds',
                                product.id,
                                event.target.checked,
                              )
                            }
                          />
                          <span>
                            {product.name}
                            {product.categoryId ? (
                              <span className="block text-[0.6rem] text-muted">
                                {categoryName.get(product.categoryId) ?? 'Uncategorised'}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </section>

        {saveError ? (
          <p role="alert" className="text-[0.74rem] text-danger">
            {saveError}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}

function CouponReportDialog({ coupon, onClose }) {
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(
    async (nextPage = 1) => {
      setLoading(true)
      setError('')
      try {
        const report = await adminApi.getCouponReport(coupon.id, { page: nextPage, limit: 20 })
        setData(report)
      } catch (loadError) {
        setError(loadError?.message || 'The redemption report could not be loaded.')
      } finally {
        setLoading(false)
      }
    },
    [coupon.id],
  )

  useEffect(() => {
    load(1)
  }, [load])

  const summary = data?.summary
  const meta = data?.meta

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={`${coupon.code} redemptions`}
      description={coupon.label}
    >
      <div className="space-y-6 px-6 py-6">
        {error ? (
          <Notice tone="warning">{error}</Notice>
        ) : null}

        <dl className="grid gap-3 sm:grid-cols-4">
          <Stat
            label="Redemptions"
            value={summary?.redemptions ?? 0}
            hint={`${summary?.cancelledRedemptions ?? 0} cancelled`}
          />
          <Stat
            label="Discount given"
            value={formatINR(summary?.discountGivenPaise ?? 0)}
            hint="Excludes cancelled orders"
            tone="warning"
          />
          <Stat
            label="Customers"
            value={summary?.uniqueCustomers ?? 0}
            hint="Distinct redeemers"
          />
          <Stat
            label="Last used"
            value={summary?.lastRedeemedAt ? formatDateTime(summary.lastRedeemedAt) : '—'}
            hint={summary?.firstRedeemedAt ? `First ${formatDateTime(summary.firstRedeemedAt)}` : 'No redemptions'}
          />
        </dl>

        {loading && !data ? (
          <p className="flex items-center gap-2 py-8 text-[0.76rem] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" /> Loading redemptions…
          </p>
        ) : null}

        {data && data.redemptions.length === 0 ? (
          <EmptyState
            compact
            icon={Gift}
            title="Not redeemed yet"
            description="Share the code with customers when the offer is ready. Redemptions appear here after an order is placed."
          />
        ) : null}

        {data && data.redemptions.length > 0 ? (
          <div className="overflow-x-auto rounded-md border border-line/70">
            <table className="w-full min-w-[36rem] text-left">
              <thead>
                <tr className="border-b border-line/60 bg-sand/25">
                  <Th>Order</Th>
                  <Th>Customer</Th>
                  <Th>Placed</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Discount</Th>
                </tr>
              </thead>
              <tbody>
                {data.redemptions.map((redemption) => {
                  const metaStatus =
                    orderStatusMeta[redemption.status] ??
                    ORDER_STATUS_EXTRA[redemption.status] ?? {
                      label: redemption.status,
                      tone: 'neutral',
                    }
                  return (
                    <tr key={redemption.id} className="border-b border-line/40 last:border-0">
                      <td className="px-4 py-3 text-[0.72rem] font-medium text-ink">
                        {redemption.code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[0.72rem] text-ink">
                          {redemption.customer?.name ?? 'Guest'}
                        </p>
                        <p className="text-[0.6rem] text-muted">
                          {redemption.customer?.phone ?? '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[0.68rem] text-muted">
                        {formatDateTime(redemption.placedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={metaStatus.tone}>{metaStatus.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right text-[0.74rem] tabular-nums text-ink">
                        {formatINR(redemption.discountPaise)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {meta && meta.pages > 1 ? (
          <div className="flex items-center justify-between text-[0.68rem] text-muted">
            <span>
              Page {meta.page} of {meta.pages} · {meta.total} redemptions
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => {
                  const next = page - 1
                  setPage(next)
                  load(next)
                }}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= meta.pages || loading}
                onClick={() => {
                  const next = page + 1
                  setPage(next)
                  load(next)
                }}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex items-center gap-2 text-[0.62rem] text-muted">
          <Repeat className="size-3.5" aria-hidden="true" /> Counts every order placed with this
          code, including cancelled ones in the total.
        </div>
      </div>
    </Dialog>
  )
}
