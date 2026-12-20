import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Infinity as InfinityIcon, Layers, Loader2, Pencil, Plus, Users } from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { usePlatformAuth } from './PlatformAuthContext'
import { platformApi } from './lib/platformApi'
import { Stat } from './components/PlatformUi'

const EMPTY_FORM = {
  code: '',
  name: '',
  description: '',
  priceMonthly: '',
  priceAnnual: '',
  isActive: true,
  features: {},
  limits: {},
}

function formatINR(paise) {
  return `₹${(Number(paise ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function formFromPlan(plan, catalog) {
  if (!plan) {
    return {
      ...EMPTY_FORM,
      features: Object.fromEntries((catalog?.features ?? []).map((item) => [item.key, false])),
      limits: Object.fromEntries((catalog?.limits ?? []).map((item) => [item.key, item.defaultValue])),
    }
  }
  return {
    code: plan.code,
    name: plan.name,
    description: plan.description ?? '',
    priceMonthly: String(plan.priceMonthlyPaise / 100),
    priceAnnual: plan.priceAnnualPaise == null ? '' : String(plan.priceAnnualPaise / 100),
    isActive: plan.isActive,
    features: Object.fromEntries(
      (catalog?.features ?? []).map((item) => [item.key, Boolean(plan.features?.[item.key])]),
    ),
    limits: Object.fromEntries(
      (catalog?.limits ?? []).map((item) => [item.key, plan.limits?.[item.key] ?? item.defaultValue]),
    ),
  }
}

function limitLabel(value, unit) {
  if (Number(value) === -1) return `Unlimited ${unit}`
  return `${Number(value ?? 0).toLocaleString('en-IN')} ${unit}`
}

export function PlatformPlansPage() {
  const { user } = usePlatformAuth()
  const canManage = user?.platformRole === 'OWNER' || user?.platformRole === 'ADMIN'
  const [plans, setPlans] = useState([])
  const [catalog, setCatalog] = useState({ features: [], limits: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await platformApi.listPlans()
      setPlans(result.plans)
      if (result.catalog?.features?.length) setCatalog(result.catalog)
    } catch (loadError) {
      setError(loadError?.message || 'Plans could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const summary = useMemo(() => {
    const active = plans.filter((plan) => plan.isActive)
    const subscriptions = plans.reduce((total, plan) => total + plan.subscriptionCount, 0)
    const monthlyValue = plans.reduce(
      (total, plan) => total + plan.priceMonthlyPaise * plan.subscriptionCount,
      0,
    )
    return { active: active.length, subscriptions, monthlyValue }
  }, [plans])

  function openCreate() {
    setForm(formFromPlan(null, catalog))
    setSaveError('')
    setDialog({ mode: 'create' })
  }

  function openEdit(plan) {
    setForm(formFromPlan(plan, catalog))
    setSaveError('')
    setDialog({ mode: 'edit', plan })
  }

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function setFeature(key, value) {
    setForm((current) => ({
      ...current,
      features: { ...current.features, [key]: value },
    }))
  }

  function setLimit(key, value) {
    setForm((current) => ({
      ...current,
      limits: { ...current.limits, [key]: value },
    }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!dialog) return
    setSaveError('')

    if (!form.name.trim()) {
      setSaveError('Give the plan a name.')
      return
    }
    if (dialog.mode === 'create' && !form.code.trim()) {
      setSaveError('Give the plan a code, such as starter or growth.')
      return
    }
    if (form.priceMonthly === '' || Number(form.priceMonthly) < 0) {
      setSaveError('Enter a monthly price (0 is allowed for a free plan).')
      return
    }

    const limits = Object.fromEntries(
      Object.entries(form.limits).map(([key, value]) => [
        key,
        value === '' ? 0 : Math.trunc(Number(value)),
      ]),
    )
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      priceMonthlyPaise: Math.round(Number(form.priceMonthly) * 100),
      priceAnnualPaise:
        form.priceAnnual === '' ? null : Math.round(Number(form.priceAnnual) * 100),
      features: form.features,
      limits,
      isActive: form.isActive,
      ...(dialog.mode === 'create' ? { code: form.code.trim() } : {}),
    }

    setSaving(true)
    try {
      if (dialog.mode === 'create') {
        await platformApi.createPlan(payload)
      } else {
        await platformApi.updatePlan(dialog.plan.id, payload)
      }
      setDialog(null)
      await load()
    } catch (submitError) {
      setSaveError(submitError?.message || 'Those plan details could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const groupedFeatures = useMemo(() => {
    const groups = new Map()
    for (const feature of catalog.features) {
      const group = feature.group ?? 'Other'
      if (!groups.has(group)) groups.set(group, [])
      groups.get(group).push(feature)
    }
    return [...groups.entries()]
  }, [catalog.features])

  return (
    <Container className="space-y-8">
      <header className="flex flex-col gap-5 border-b border-line/60 pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <Eyebrow rule>Platform · Plans</Eyebrow>
          <h1 className="mt-5 font-display text-[2.2rem] leading-tight text-ink sm:text-[2.7rem]">
            What each bakery can do
          </h1>
          <p className="mt-3 text-[0.88rem] leading-relaxed text-muted">
            Plans are data, not code. Toggle features and set limits here and the API enforces them
            immediately for every bakery on the plan.
          </p>
        </div>
        {canManage ? (
          <Button size="sm" icon={Plus} onClick={openCreate}>
            New plan
          </Button>
        ) : null}
      </header>

      {error ? (
        <Notice tone="warning" title="Plans are unavailable">
          {error}
        </Notice>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Plans" value={plans.length} hint="Every plan, archived included" />
        <Stat label="Active" value={summary.active} hint="Available for new bakeries" tone="success" />
        <Stat
          label="Subscriptions"
          value={summary.subscriptions}
          hint="Bakeries with a subscription row"
          tone="brand"
        />
        <Stat
          label="Monthly list value"
          value={formatINR(summary.monthlyValue)}
          hint="Price × subscribers, not invoiced revenue"
        />
      </dl>

      {loading && plans.length === 0 ? (
        <div className="flex items-center justify-center gap-3 py-16 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Loading plans
        </div>
      ) : plans.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No plans yet"
          description="Create the first plan to start onboarding bakeries."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {plans.map((plan) => {
            const enabledFeatures = catalog.features.filter(
              (feature) => plan.features?.[feature.key],
            )
            return (
              <article
                key={plan.id}
                className={cn(
                  'flex flex-col rounded-md border bg-paper p-5',
                  plan.isActive ? 'border-line/70' : 'border-line/50 opacity-75',
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-[1.5rem] leading-none text-ink">{plan.name}</h2>
                      <Badge tone={plan.isActive ? 'success' : 'outline'}>
                        {plan.isActive ? 'Active' : 'Archived'}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono text-[0.64rem] uppercase tracking-[0.1em] text-muted">
                      {plan.code}
                    </p>
                    {plan.description ? (
                      <p className="mt-2 max-w-md text-[0.76rem] leading-relaxed text-muted">
                        {plan.description}
                      </p>
                    ) : null}
                  </div>
                  {canManage ? (
                    <Button variant="ghost" size="sm" icon={Pencil} onClick={() => openEdit(plan)}>
                      Edit
                    </Button>
                  ) : null}
                </div>

                <div className="mt-4 flex items-baseline gap-2">
                  <span className="font-display text-2xl leading-none text-ink">
                    {formatINR(plan.priceMonthlyPaise)}
                  </span>
                  <span className="text-[0.66rem] uppercase tracking-[0.14em] text-muted">/ month</span>
                  <span className="ml-auto flex items-center gap-1.5 text-[0.68rem] text-muted">
                    <Users className="size-3.5" aria-hidden="true" />
                    {plan.subscriptionCount} {plan.subscriptionCount === 1 ? 'bakery' : 'bakeries'}
                  </span>
                </div>
                <p className="mt-1 text-[0.66rem] text-muted">
                  {plan.priceAnnualPaise
                    ? `${formatINR(plan.priceAnnualPaise)} billed annually`
                    : 'No annual price set'}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {enabledFeatures.length ? (
                    enabledFeatures.map((feature) => (
                      <Badge key={feature.key} tone="champagne">
                        <Check className="size-2.5" aria-hidden="true" />
                        {feature.label}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-[0.7rem] text-muted">No features enabled.</span>
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line/60 pt-3">
                  {catalog.limits.map((limit) => {
                    const value = plan.limits?.[limit.key] ?? limit.defaultValue
                    return (
                      <div key={limit.key} className="min-w-0">
                        <dt className="truncate text-[0.56rem] uppercase tracking-[0.14em] text-muted">
                          {limit.label}
                        </dt>
                        <dd className="mt-0.5 flex items-center gap-1 text-[0.74rem] text-ink">
                          {Number(value) === -1 ? (
                            <InfinityIcon className="size-3.5 text-brand" aria-hidden="true" />
                          ) : null}
                          {Number(value) === -1 ? 'Unlimited' : limitLabel(value, limit.unit)}
                        </dd>
                      </div>
                    )
                  })}
                </dl>
              </article>
            )
          })}
        </div>
      )}

      <Dialog
        open={Boolean(dialog)}
        onClose={saving ? () => {} : () => setDialog(null)}
        title={dialog?.mode === 'create' ? 'New plan' : `Edit ${dialog?.plan?.name ?? 'plan'}`}
        description="Feature toggles and limits are enforced by the API, not only hidden in the interface."
        size="lg"
        bodyClassName="px-6 py-5"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" size="sm" onClick={() => setDialog(null)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="platform-plan-form" size="sm" loading={saving}>
              {dialog?.mode === 'create' ? 'Create plan' : 'Save plan'}
            </Button>
          </div>
        }
      >
        <form id="platform-plan-form" onSubmit={handleSubmit} className="space-y-6" noValidate>
          {saveError ? (
            <Notice tone="warning" title="We couldn't save this plan">
              {saveError}
            </Notice>
          ) : null}

          <fieldset className="space-y-4">
            <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
              Identity & pricing
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Plan name" htmlFor="plan-name" required>
                <Input
                  id="plan-name"
                  value={form.name}
                  onChange={(event) => setField('name', event.target.value)}
                  required
                />
              </Field>
              <Field
                label="Plan code"
                htmlFor="plan-code"
                required={dialog?.mode === 'create'}
                hint={
                  dialog?.mode === 'edit'
                    ? 'The code is permanent so existing subscriptions never break.'
                    : 'Lowercase letters, numbers and hyphens.'
                }
              >
                <Input
                  id="plan-code"
                  value={form.code}
                  onChange={(event) => setField('code', event.target.value.toLowerCase())}
                  disabled={dialog?.mode === 'edit'}
                  placeholder="growth"
                />
              </Field>
              <Field label="Description" htmlFor="plan-description" optional className="sm:col-span-2">
                <Input
                  id="plan-description"
                  value={form.description}
                  onChange={(event) => setField('description', event.target.value)}
                />
              </Field>
              <Field label="Monthly price (₹)" htmlFor="plan-monthly" required>
                <Input
                  id="plan-monthly"
                  type="number"
                  min="0"
                  step="1"
                  value={form.priceMonthly}
                  onChange={(event) => setField('priceMonthly', event.target.value)}
                  required
                />
              </Field>
              <Field
                label="Annual price (₹)"
                htmlFor="plan-annual"
                optional
                hint="Leave blank if the plan is monthly only."
              >
                <Input
                  id="plan-annual"
                  type="number"
                  min="0"
                  step="1"
                  value={form.priceAnnual}
                  onChange={(event) => setField('priceAnnual', event.target.value)}
                />
              </Field>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-md border border-line/70 bg-sand/25 px-4 py-3">
              <div>
                <p className="text-[0.74rem] font-medium text-ink">Plan active</p>
                <p className="mt-0.5 text-[0.68rem] text-muted">
                  Archived plans stay on existing bakeries but cannot be selected for new ones.
                </p>
              </div>
              <Toggle
                checked={form.isActive}
                onChange={(value) => setField('isActive', value)}
                label="Plan active"
              />
            </div>
          </fieldset>

          <fieldset className="space-y-4 border-t border-line/60 pt-5">
            <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
              Features
            </legend>
            {groupedFeatures.map(([group, features]) => (
              <div key={group}>
                <p className="mb-2 text-[0.56rem] uppercase tracking-[0.16em] text-muted">{group}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {features.map((feature) => (
                    <div
                      key={feature.key}
                      className="flex items-start justify-between gap-3 rounded-sm border border-line/60 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[0.74rem] font-medium text-ink">{feature.label}</p>
                        <p className="mt-0.5 text-[0.64rem] leading-relaxed text-muted">
                          {feature.description}
                        </p>
                      </div>
                      <Toggle
                        checked={Boolean(form.features[feature.key])}
                        onChange={(value) => setFeature(feature.key, value)}
                        label={`Enable ${feature.label}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>

          <fieldset className="space-y-4 border-t border-line/60 pt-5">
            <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
              Limits
            </legend>
            <p className="-mt-2 text-[0.7rem] text-muted">Use −1 for unlimited.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {catalog.limits.map((limit) => (
                <Field
                  key={limit.key}
                  label={`${limit.label} (${limit.unit})`}
                  htmlFor={`plan-limit-${limit.key}`}
                  hint={limit.description}
                >
                  <Input
                    id={`plan-limit-${limit.key}`}
                    type="number"
                    min="-1"
                    step="1"
                    value={form.limits[limit.key] ?? ''}
                    onChange={(event) => setLimit(limit.key, event.target.value)}
                  />
                </Field>
              ))}
            </div>
          </fieldset>
        </form>
      </Dialog>
    </Container>
  )
}
