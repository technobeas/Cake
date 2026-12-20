import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Globe2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Store,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { usePlatformAuth } from './PlatformAuthContext'
import { platformApi } from './lib/platformApi'
import { PlatformShopDialog } from './PlatformShopDialog'
import {
  formatPlatformDate,
  ShopStatusBadge,
  SHOP_STATUS_OPTIONS,
  Stat,
  Th,
} from './components/PlatformUi'

const PAGE_SIZE = 20
const EMPTY_FILTERS = { q: '', status: '', domain: '' }

function slugify(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

const EMPTY_FORM = {
  name: '',
  slug: '',
  subdomain: '',
  customDomain: '',
  phone: '',
  email: '',
  ownerName: '',
  ownerEmail: '',
  ownerPhone: '',
  ownerPassword: '',
  planCode: 'growth',
  status: 'TRIAL',
  trialDays: 14,
}

export function PlatformShopsPage() {
  const { canManage } = usePlatformAuth()
  const [shops, setShops] = useState([])
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [summary, setSummary] = useState(null)
  const [plans, setPlans] = useState([])
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [creating, setCreating] = useState(false)
  const [managingId, setManagingId] = useState(null)

  const load = useCallback(async (nextFilters, nextPage) => {
    setLoading(true)
    setError('')
    try {
      const result = await platformApi.listShops({
        q: nextFilters.q.trim() || undefined,
        status: nextFilters.status || undefined,
        domain: nextFilters.domain || undefined,
        page: nextPage,
        limit: PAGE_SIZE,
      })
      setShops(result.shops)
      setMeta(result.meta ?? { page: nextPage, pages: 1, total: result.shops.length })
    } catch (loadError) {
      setError(loadError?.message || 'Bakeries could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await platformApi.summary())
    } catch {
      // The list remains useful when the summary widget cannot load.
    }
  }, [])

  useEffect(() => {
    loadSummary()
    platformApi
      .plans()
      .then(setPlans)
      .catch(() => setPlans([]))
  }, [loadSummary])

  useEffect(() => {
    const timer = setTimeout(() => load(filters, page), filters.q ? 280 : 0)
    return () => clearTimeout(timer)
  }, [filters, page, load])

  const pages = useMemo(() => Math.max(1, meta?.pages ?? 1), [meta])

  function updateFilters(patch) {
    setFilters((current) => ({ ...current, ...patch }))
    setPage(1)
  }

  async function refreshAll() {
    await Promise.all([load(filters, page), loadSummary()])
  }

  return (
    <Container className="space-y-8">
      <header className="flex flex-col gap-6 border-b border-line/60 pb-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <Eyebrow rule>Platform · Bakeries</Eyebrow>
          <h1 className="mt-5 font-display text-[2.2rem] leading-tight text-ink sm:text-[2.7rem]">
            Bakeries on the atelier
          </h1>
          <p className="mt-3 text-[0.88rem] leading-relaxed text-muted">
            Each bakery is a separate tenant with its own storefront slug, domain, owner account
            and immutable audit trail. Support roles can inspect; owners and admins can change.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            icon={RefreshCw}
            onClick={refreshAll}
            loading={loading}
          >
            Refresh
          </Button>
          {canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setCreating(true)} disabled={!plans.length}>
              Add bakery
            </Button>
          ) : (
            <Badge tone="outline">Read-only support access</Badge>
          )}
        </div>
      </header>

      {error ? (
        <Notice tone="warning" title="The bakery list is unavailable">
          {error}
        </Notice>
      ) : null}
      {feedback ? (
        <Notice tone="success" title="Platform updated">
          {feedback}
        </Notice>
      ) : null}

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Total bakeries" value={summary?.total ?? '—'} hint="Every tenant on the platform" />
        <Stat
          label="Active"
          value={summary?.active ?? '—'}
          hint={`${summary?.newThisMonth ?? 0} joined this month`}
          tone="success"
        />
        <Stat label="On trial" value={summary?.trial ?? '—'} hint="Awaiting a paid subscription" tone="brand" />
        <Stat
          label="Custom domains"
          value={summary?.customDomains ?? '—'}
          hint="Configured beyond the platform subdomain"
        />
        <Stat
          label="Verification due"
          value={summary?.pendingVerification ?? '—'}
          hint="Custom domains awaiting DNS verification"
          tone={summary?.pendingVerification ? 'warning' : 'ink'}
        />
      </dl>

      <section className="rounded-md border border-line/70 bg-paper">
        <div className="flex flex-col gap-3 border-b border-line/60 p-4 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            />
            <Input
              type="search"
              value={filters.q}
              onChange={(event) => updateFilters({ q: event.target.value })}
              placeholder="Search name, slug, domain, email"
              aria-label="Search bakeries"
              className="h-10 pl-10 text-[0.82rem]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto">
            <Select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(event) => updateFilters({ status: event.target.value })}
              className="h-10 text-[0.78rem]"
            >
              <option value="">All statuses</option>
              {SHOP_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by domain"
              value={filters.domain}
              onChange={(event) => updateFilters({ domain: event.target.value })}
              className="h-10 text-[0.78rem]"
            >
              <option value="">All domains</option>
              <option value="CUSTOM">Custom domain</option>
              <option value="NONE">No custom domain</option>
            </Select>
          </div>
        </div>

        {loading && shops.length === 0 ? (
          <div className="flex items-center justify-center gap-3 py-16 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Loading bakeries
          </div>
        ) : shops.length === 0 ? (
          <EmptyState
            icon={Store}
            title={filters.q || filters.status || filters.domain ? 'No bakeries match' : 'No bakeries yet'}
            description={
              filters.q || filters.status || filters.domain
                ? 'Clear the filters or try another search.'
                : 'Register the first bakery to generate its tenant ID, slug and owner account.'
            }
            action={
              canManage && !filters.q && !filters.status && !filters.domain ? (
                <Button size="sm" icon={Plus} onClick={() => setCreating(true)}>
                  Add bakery
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left">
                <thead className="border-b border-line/50">
                  <tr>
                    <Th>Bakery</Th>
                    <Th>Owner</Th>
                    <Th>Status</Th>
                    <Th>Domains</Th>
                    <Th>Plan</Th>
                    <Th>Joined</Th>
                    <Th className="text-right">Manage</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/45">
                  {shops.map((shop) => (
                    <tr key={shop.id} className="align-middle transition-colors hover:bg-sand/25">
                      <td className="px-4 py-3.5">
                        <p className="text-[0.82rem] font-medium text-ink">{shop.name}</p>
                        <p className="mt-0.5 font-mono text-[0.68rem] text-muted">{shop.slug}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-[0.78rem] text-ink">{shop.owner?.name || '—'}</p>
                        <p className="mt-0.5 text-[0.68rem] text-muted">{shop.owner?.email || 'No owner'}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <ShopStatusBadge status={shop.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-mono text-[0.7rem] text-ink">{shop.subdomain || '—'}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[0.68rem] text-muted">
                          {shop.customDomain ? (
                            <>
                              <Globe2 className="size-3" aria-hidden="true" />
                              {shop.customDomain}
                              <Badge tone={shop.customDomainVerified ? 'success' : 'warning'}>
                                {shop.customDomainVerified ? 'Verified' : 'Unverified'}
                              </Badge>
                            </>
                          ) : (
                            'Platform subdomain only'
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-[0.76rem] text-ink">
                        {shop.subscription?.plan?.name || '—'}
                        <p className="mt-0.5 text-[0.64rem] uppercase tracking-[0.12em] text-muted">
                          {shop.subscription?.status || 'No subscription'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-[0.76rem] text-muted">
                        {formatPlatformDate(shop.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button variant="ghost" size="sm" onClick={() => setManagingId(shop.id)}>
                          Open
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-line/45 lg:hidden">
              {shops.map((shop) => (
                <li key={shop.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[0.86rem] font-medium text-ink">{shop.name}</p>
                      <p className="mt-0.5 font-mono text-[0.68rem] text-muted">{shop.slug}</p>
                    </div>
                    <ShopStatusBadge status={shop.status} />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-[0.7rem]">
                    <div>
                      <dt className="text-[0.54rem] uppercase tracking-[0.14em] text-muted">Owner</dt>
                      <dd className="mt-0.5 truncate text-ink">{shop.owner?.name || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[0.54rem] uppercase tracking-[0.14em] text-muted">Plan</dt>
                      <dd className="mt-0.5 text-ink">{shop.subscription?.plan?.name || '—'}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[0.54rem] uppercase tracking-[0.14em] text-muted">Domain</dt>
                      <dd className="mt-0.5 truncate font-mono text-ink">
                        {shop.customDomain || shop.subdomain || '—'}
                      </dd>
                    </div>
                  </dl>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4 w-full"
                    onClick={() => setManagingId(shop.id)}
                  >
                    Open bakery
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="flex flex-col gap-3 border-t border-line/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[0.68rem] text-muted">
            {meta?.total ?? shops.length} {(meta?.total ?? shops.length) === 1 ? 'bakery' : 'bakeries'}
            {pages > 1 ? ` · page ${page} of ${pages}` : ''}
          </p>
          {pages > 1 ? (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                icon={ChevronLeft}
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <Button
                variant="ghost"
                size="sm"
                trailingIcon={ChevronRight}
                disabled={page >= pages || loading}
                onClick={() => setPage((current) => Math.min(pages, current + 1))}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <OnboardingDialog
        open={creating}
        onClose={() => setCreating(false)}
        plans={plans}
        onCreated={async (shop) => {
          setCreating(false)
          setFeedback(
            `${shop.name} is registered with tenant ${shop.slug}${shop.subdomain ? ` at ${shop.subdomain}` : ''}.`,
          )
          setManagingId(shop.id)
          await refreshAll()
        }}
      />

      <PlatformShopDialog
        shopId={managingId}
        open={Boolean(managingId)}
        canManage={canManage}
        onClose={() => setManagingId(null)}
        onSaved={async (shop) => {
          setFeedback(`${shop.name} was updated.`)
          await refreshAll()
        }}
      />
    </Container>
  )
}

function OnboardingDialog({ open, onClose, plans, onCreated }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [slugEdited, setSlugEdited] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm({ ...EMPTY_FORM, planCode: plans[0]?.code || 'growth' })
    setSlugEdited(false)
    setError('')
  }, [open, plans])

  const selectedPlan = plans.find((plan) => plan.code === form.planCode) ?? null

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function handleNameChange(value) {
    setForm((current) => ({
      ...current,
      name: value,
      slug: slugEdited ? current.slug : slugify(value),
      ...(slugEdited ? {} : { subdomain: current.subdomain || slugify(value).slice(0, 40) }),
    }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!form.name.trim() || !form.ownerName.trim() || !form.ownerEmail.trim() || !form.ownerPassword) {
      setError('Bakery name, owner name, owner email and a password are required.')
      return
    }
    if (form.ownerPassword.length < 8) {
      setError('Use at least 8 characters for the owner password.')
      return
    }

    setSubmitting(true)
    try {
      const shop = await platformApi.createShop({
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        subdomain: form.subdomain.trim() || undefined,
        customDomain: form.customDomain.trim() || undefined,
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
        ownerName: form.ownerName.trim(),
        ownerEmail: form.ownerEmail.trim(),
        ownerPhone: form.ownerPhone.trim() || undefined,
        ownerPassword: form.ownerPassword,
        planCode: form.planCode,
        status: form.status,
        trialDays: Number(form.trialDays) || 14,
      })
      await onCreated(shop)
    } catch (submitError) {
      setError(submitError?.message || 'The bakery could not be registered.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Register a bakery"
      description="Creates the tenant, its storefront addresses and the owner's studio account in one transaction."
      size="lg"
      bodyClassName="px-6 py-5"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="platform-onboard-form"
            size="sm"
            loading={submitting}
            disabled={!plans.length}
          >
            Register bakery
          </Button>
        </div>
      }
    >
      <form id="platform-onboard-form" onSubmit={handleSubmit} className="space-y-6" noValidate>
        {error ? (
          <Notice tone="warning" title="We couldn't register this bakery">
            {error}
          </Notice>
        ) : null}

        <fieldset className="space-y-4">
          <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
            Bakery profile
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bakery name" htmlFor="onboard-name" required className="sm:col-span-2">
              <Input
                id="onboard-name"
                value={form.name}
                onChange={(event) => handleNameChange(event.target.value)}
                placeholder="Your bakery"
                required
              />
            </Field>
            <Field
              label="Storefront slug"
              htmlFor="onboard-slug"
              hint="Lowercase, becomes the public storefront tenant key."
            >
              <Input
                id="onboard-slug"
                value={form.slug}
                onChange={(event) => {
                  setSlugEdited(true)
                  setField('slug', slugify(event.target.value))
                }}
                placeholder="the-cake-atelier"
              />
            </Field>
            <Field
              label="Platform subdomain"
              htmlFor="onboard-subdomain"
              hint="Reserved on the platform domain, e.g. atelier.yourplatform.com."
            >
              <Input
                id="onboard-subdomain"
                value={form.subdomain}
                onChange={(event) => setField('subdomain', slugify(event.target.value))}
                placeholder="the-cake-atelier"
              />
            </Field>
            <Field
              label="Custom domain"
              htmlFor="onboard-custom-domain"
              optional
              hint="A customer-facing domain such as cakes.yourbakery.com."
              className="sm:col-span-2"
            >
              <Input
                id="onboard-custom-domain"
                value={form.customDomain}
                onChange={(event) => setField('customDomain', event.target.value)}
                placeholder="cakes.yourbakery.com"
              />
            </Field>
            <Field label="Bakery email" htmlFor="onboard-email" optional>
              <Input
                id="onboard-email"
                type="email"
                value={form.email}
                onChange={(event) => setField('email', event.target.value)}
                placeholder="hello@yourbakery.com"
              />
            </Field>
            <Field label="Bakery phone" htmlFor="onboard-phone" optional>
              <Input
                id="onboard-phone"
                value={form.phone}
                onChange={(event) => setField('phone', event.target.value)}
                placeholder="+91 98765 43210"
              />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4 border-t border-line/60 pt-5">
          <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
            Owner account
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Owner name" htmlFor="onboard-owner-name" required>
              <Input
                id="onboard-owner-name"
                value={form.ownerName}
                onChange={(event) => setField('ownerName', event.target.value)}
                placeholder="Owner name"
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Owner email" htmlFor="onboard-owner-email" required>
              <Input
                id="onboard-owner-email"
                type="email"
                value={form.ownerEmail}
                onChange={(event) => setField('ownerEmail', event.target.value)}
                placeholder="owner@yourbakery.com"
                autoComplete="off"
                required
              />
            </Field>
            <Field label="Owner phone" htmlFor="onboard-owner-phone" optional>
              <Input
                id="onboard-owner-phone"
                value={form.ownerPhone}
                onChange={(event) => setField('ownerPhone', event.target.value)}
                placeholder="98765 43210"
                autoComplete="off"
              />
            </Field>
            <Field
              label="Initial password"
              htmlFor="onboard-owner-password"
              required
              hint="Share it with the owner securely; they can change it after signing in."
            >
              <Input
                id="onboard-owner-password"
                type="password"
                value={form.ownerPassword}
                onChange={(event) => setField('ownerPassword', event.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                required
              />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4 border-t border-line/60 pt-5">
          <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
            Subscription & status
          </legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Plan" htmlFor="onboard-plan">
              <Select
                id="onboard-plan"
                value={form.planCode}
                onChange={(event) => setField('planCode', event.target.value)}
              >
                {plans.map((plan) => (
                  <option key={plan.code} value={plan.code}>
                    {plan.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Shop status" htmlFor="onboard-status">
              <Select
                id="onboard-status"
                value={form.status}
                onChange={(event) => setField('status', event.target.value)}
              >
                <option value="TRIAL">Trial</option>
                <option value="ACTIVE">Active</option>
              </Select>
            </Field>
            <Field label="Trial days" htmlFor="onboard-trial-days">
              <Input
                id="onboard-trial-days"
                type="number"
                min="1"
                max="90"
                value={form.trialDays}
                onChange={(event) => setField('trialDays', event.target.value)}
              />
            </Field>
          </div>
          <p className={cn('text-[0.72rem] leading-relaxed text-muted')}>
            {selectedPlan
              ? `${selectedPlan.name} plan · ${selectedPlan.description || 'Entitlements resolve from the plan record.'}`
              : 'Choose a plan to attach the initial subscription.'}
          </p>
        </fieldset>
      </form>
    </Dialog>
  )
}
