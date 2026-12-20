import { useEffect, useState } from 'react'
import { Check, Copy, Globe2, Loader2, RefreshCw, ShieldAlert } from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Toggle } from '../design-system/components/forms/Toggle'
import { formatShortDate, relativeTime } from '../design-system/utilities/dates'
import { platformApi } from './lib/platformApi'
import {
  actionLabel,
  formatPlatformDate,
  ShopStatusBadge,
  SHOP_STATUS_OPTIONS,
} from './components/PlatformUi'

const EMPTY_FORM = {
  name: '',
  legalName: '',
  phone: '',
  email: '',
  logoUrl: '',
  status: 'PENDING',
  subdomain: '',
  customDomain: '',
  customDomainVerified: false,
  ownerName: '',
  ownerEmail: '',
  ownerPhone: '',
}

function formFromShop(shop) {
  return {
    name: shop.name ?? '',
    legalName: shop.legalName ?? '',
    phone: shop.phone ?? '',
    email: shop.email ?? '',
    logoUrl: shop.logoUrl ?? '',
    status: shop.status ?? 'PENDING',
    subdomain: shop.subdomain ?? '',
    customDomain: shop.customDomain ?? '',
    customDomainVerified: Boolean(shop.customDomainVerified),
    ownerName: shop.owner?.name ?? '',
    ownerEmail: shop.owner?.email ?? '',
    ownerPhone: shop.owner?.phone ?? '',
  }
}

function metadataSummary(metadata) {
  if (!metadata || typeof metadata !== 'object') return ''
  if (metadata.from && metadata.to) return `${metadata.from} → ${metadata.to}`
  if (Array.isArray(metadata.fields)) return metadata.fields.join(', ')
  if (metadata.customDomain) return metadata.customDomain
  if (metadata.subdomain) return metadata.subdomain
  if (metadata.slug) return metadata.slug
  return ''
}

export function PlatformShopDialog({ shopId, open, canManage, onClose, onSaved }) {
  const [shop, setShop] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [activity, setActivity] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [domain, setDomain] = useState(null)
  const [verifyError, setVerifyError] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [copied, setCopied] = useState('')
  const [entitlements, setEntitlements] = useState(null)
  const [catalog, setCatalog] = useState({ features: [], limits: [] })
  const [planOptions, setPlanOptions] = useState([])
  const [planCode, setPlanCode] = useState('')
  const [changingPlan, setChangingPlan] = useState(false)
  const [planError, setPlanError] = useState('')
  const [planFeedback, setPlanFeedback] = useState('')
  const [entitlementDraft, setEntitlementDraft] = useState({ features: {}, limits: {} })
  const [savingEntitlements, setSavingEntitlements] = useState(false)
  const [entitlementError, setEntitlementError] = useState('')
  const [entitlementFeedback, setEntitlementFeedback] = useState('')

  useEffect(() => {
    if (!open || !shopId) return undefined
    let active = true
    setLoading(true)
    setLoadError('')
    setSaveError('')
    setFeedback('')

    Promise.all([
      platformApi.getShop(shopId),
      platformApi.listActivity({ shopId, page: 1, limit: 8 }).catch(() => ({ activity: [] })),
      platformApi.getDomain(shopId).catch(() => null),
      platformApi.getShopEntitlements(shopId).catch(() => null),
      platformApi.listPlans().catch(() => ({ plans: [], catalog: null })),
    ])
      .then(([nextShop, activityResult, domainInfo, nextEntitlements, planResult]) => {
        if (!active) return
        setShop(nextShop)
        setForm(formFromShop(nextShop))
        setActivity(activityResult.activity ?? [])
        setDomain(domainInfo)
        setEntitlements(nextEntitlements)
        setEntitlementDraft({
          features: nextEntitlements?.features ?? {},
          limits: nextEntitlements?.limits ?? {},
        })
        if (planResult.catalog?.features?.length) setCatalog(planResult.catalog)
        setPlanOptions(planResult.plans.filter((plan) => plan.isActive))
        setPlanCode(nextEntitlements?.plan?.code ?? planResult.plans.find((plan) => plan.isActive)?.code ?? '')
      })
      .catch((error) => {
        if (active) setLoadError(error?.message || 'That bakery could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [open, shopId])

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function refreshActivity() {
    if (!shopId) return
    try {
      const result = await platformApi.listActivity({ shopId, page: 1, limit: 8 })
      setActivity(result.activity ?? [])
    } catch {
      // Activity is supplementary; a stale list is better than hiding the shop.
    }
  }

  async function copyValue(key, value) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(key)
      window.setTimeout(() => setCopied(''), 1600)
    } catch {
      setCopied('')
    }
  }

  async function handleVerifyDomain() {
    if (!shop || !canManage) return
    setVerifyError('')
    setFeedback('')
    setVerifying(true)
    try {
      const result = await platformApi.verifyDomain(shop.id)
      if (result.shop) {
        setShop(result.shop)
        setForm((current) => ({ ...current, customDomainVerified: true }))
      }
      if (result.domain) setDomain((current) => ({ ...current, record: result.domain }))
      setDomain((current) => ({ ...current, verified: true, verifiedAt: new Date().toISOString() }))
      setFeedback('DNS record matched. The custom domain is now verified.')
      await refreshActivity()
      await onSaved?.(result.shop)
    } catch (error) {
      if (error?.details?.record) setDomain((current) => ({ ...current, record: error.details.record }))
      setVerifyError(error?.message || 'The DNS record could not be checked yet.')
    } finally {
      setVerifying(false)
    }
  }

  async function handleChangePlan() {
    if (!shop || !canManage || !planCode) return
    setPlanError('')
    setPlanFeedback('')
    setChangingPlan(true)
    try {
      const result = await platformApi.assignShopPlan(shop.id, { planCode })
      if (result.shop) {
        setShop(result.shop)
        setForm(formFromShop(result.shop))
      }
      if (result.entitlements) {
        setEntitlements(result.entitlements)
        setEntitlementDraft({
          features: result.entitlements.features ?? {},
          limits: result.entitlements.limits ?? {},
        })
      }
      setPlanFeedback('Plan changed. New entitlements apply immediately.')
      await refreshActivity()
      await onSaved?.(result.shop)
    } catch (error) {
      setPlanError(error?.message || 'The plan could not be changed.')
    } finally {
      setChangingPlan(false)
    }
  }

  async function handleSave(event) {
    event.preventDefault()
    if (!shop || !canManage) return
    setSaveError('')
    setFeedback('')

    if (!form.name.trim()) {
      setSaveError('The bakery needs a name.')
      return
    }
    if (!form.ownerName.trim() || !form.ownerEmail.trim()) {
      setSaveError('The owner name and email cannot be empty.')
      return
    }

    setSaving(true)
    try {
      const updated = await platformApi.updateShop(shop.id, {
        name: form.name.trim(),
        legalName: form.legalName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        logoUrl: form.logoUrl.trim(),
        status: form.status,
        subdomain: form.subdomain.trim() ? form.subdomain.trim() : null,
        customDomain: form.customDomain.trim(),
        customDomainVerified: form.customDomain.trim() ? form.customDomainVerified : false,
        ownerName: form.ownerName.trim(),
        ownerEmail: form.ownerEmail.trim(),
        ownerPhone: form.ownerPhone.trim(),
      })
      setShop(updated)
      setForm(formFromShop(updated))
      setDomain(await platformApi.getDomain(updated.id).catch(() => null))
      setFeedback('Changes saved and written to the platform audit trail.')
      await refreshActivity()
      await onSaved?.(updated)
    } catch (error) {
      setSaveError(error?.message || 'Those changes could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  function setDraftFeature(key, value) {
    setEntitlementDraft((current) => ({
      ...current,
      features: { ...current.features, [key]: value },
    }))
  }

  function setDraftLimit(key, value) {
    setEntitlementDraft((current) => ({
      ...current,
      limits: { ...current.limits, [key]: value },
    }))
  }

  async function saveEntitlementOverrides(reset = false) {
    if (!shop || !canManage) return
    setEntitlementError('')
    setEntitlementFeedback('')
    setSavingEntitlements(true)
    try {
      const payload = reset
        ? { features: {}, limits: {}, replace: true }
        : (() => {
            const planFeatures = entitlements?.plan?.features ?? {}
            const planLimits = entitlements?.plan?.limits ?? {}
            const featureChanges = Object.fromEntries(
              Object.entries(entitlementDraft.features).filter(
                ([key, value]) => Boolean(value) !== Boolean(planFeatures[key]),
              ),
            )
            const limitChanges = Object.fromEntries(
              Object.entries(entitlementDraft.limits).filter(
                ([key, value]) => Number(value) !== Number(planLimits[key] ?? 0),
              ),
            )
            return { features: featureChanges, limits: limitChanges, replace: true }
          })()
      const next = await platformApi.updateShopEntitlements(shop.id, payload)
      if (next) {
        setEntitlements(next)
        setEntitlementDraft({ features: next.features ?? {}, limits: next.limits ?? {} })
      }
      setEntitlementFeedback(
        reset
          ? 'Overrides cleared. This bakery is back on its plan defaults.'
          : 'Feature and limit overrides saved for this bakery.',
      )
      await refreshActivity()
    } catch (error) {
      setEntitlementError(error?.message || 'The overrides could not be saved.')
    } finally {
      setSavingEntitlements(false)
    }
  }

  const enabledFeatures = catalog.features.filter(
    (feature) => entitlements?.features?.[feature.key],
  )
  const usageByLimit = {
    products: entitlements?.usage?.products ?? 0,
    staff: entitlements?.usage?.staff ?? 0,
    monthly_orders: entitlements?.usage?.monthlyOrders ?? 0,
    storage_mb: entitlements?.usage?.storageMb ?? 0,
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? () => {} : onClose}
      title={shop?.name || 'Bakery details'}
      description={
        shop
          ? `${shop.slug} · tenant since ${formatPlatformDate(shop.createdAt)}`
          : 'Tenant profile, domains and audit history.'
      }
      size="lg"
      bodyClassName="px-6 py-5"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[0.66rem] text-muted">
            {shop ? `${shop.counts?.members ?? 0} team · ${shop.counts?.orders ?? 0} orders · ${shop.counts?.customers ?? 0} customers` : ''}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
              Close
            </Button>
            {canManage ? (
              <Button
                type="submit"
                form="platform-shop-form"
                size="sm"
                loading={saving}
                disabled={loading || !shop}
              >
                Save changes
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-3 py-16 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Loading bakery
        </div>
      ) : loadError ? (
        <Notice tone="warning" title="This bakery is unavailable">
          {loadError}
        </Notice>
      ) : shop ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <ShopStatusBadge status={shop.status} />
            <Badge tone="outline">{shop.subscription?.plan?.name || 'No plan'}</Badge>
            <Badge tone={shop.subscription?.status === 'ACTIVE' ? 'success' : 'info'}>
              {shop.subscription?.status || 'No subscription'}
            </Badge>
            {shop.customDomain ? (
              <Badge tone={shop.customDomainVerified ? 'success' : 'warning'}>
                {shop.customDomainVerified ? 'Domain verified' : 'Domain unverified'}
              </Badge>
            ) : null}
          </div>

          {!canManage ? (
            <Notice tone="neutral" icon={false} title="Read-only platform access">
              Your support role can inspect tenant profiles, domains and activity but cannot change
              them. Ask a platform owner or admin to make edits.
            </Notice>
          ) : null}
          {saveError ? (
            <Notice tone="warning" title="We couldn't save this">
              {saveError}
            </Notice>
          ) : null}
          {feedback ? (
            <Notice tone="success" title="Saved">
              {feedback}
            </Notice>
          ) : null}

          <form id="platform-shop-form" onSubmit={handleSave} className="space-y-6" noValidate>
            <fieldset className="space-y-4" disabled={!canManage}>
              <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
                Bakery profile
              </legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Bakery name" htmlFor="shop-name" required>
                  <Input
                    id="shop-name"
                    value={form.name}
                    onChange={(event) => setField('name', event.target.value)}
                    required
                  />
                </Field>
                <Field label="Legal name" htmlFor="shop-legal-name" optional>
                  <Input
                    id="shop-legal-name"
                    value={form.legalName}
                    onChange={(event) => setField('legalName', event.target.value)}
                    placeholder="Registered business name"
                  />
                </Field>
                <Field label="Contact email" htmlFor="shop-email" optional>
                  <Input
                    id="shop-email"
                    type="email"
                    value={form.email}
                    onChange={(event) => setField('email', event.target.value)}
                    placeholder="hello@yourbakery.com"
                  />
                </Field>
                <Field label="Contact phone" htmlFor="shop-phone" optional>
                  <Input
                    id="shop-phone"
                    value={form.phone}
                    onChange={(event) => setField('phone', event.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </Field>
                <Field label="Logo URL" htmlFor="shop-logo" optional className="sm:col-span-2">
                  <Input
                    id="shop-logo"
                    value={form.logoUrl}
                    onChange={(event) => setField('logoUrl', event.target.value)}
                    placeholder="/uploads/logo.png or https://…"
                  />
                </Field>
              </div>
            </fieldset>

            <fieldset className="space-y-4 border-t border-line/60 pt-5" disabled={!canManage}>
              <legend className="flex items-center gap-2 text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
                <Globe2 className="size-3.5" aria-hidden="true" />
                Domains
              </legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Platform subdomain"
                  htmlFor="shop-subdomain"
                  hint="Resolved before the custom domain on the platform host."
                >
                  <Input
                    id="shop-subdomain"
                    value={form.subdomain}
                    onChange={(event) => setField('subdomain', event.target.value)}
                    placeholder="the-cake-atelier"
                  />
                </Field>
                <Field
                  label="Custom domain"
                  htmlFor="shop-custom-domain"
                  optional
                  hint="Apex or subdomain, without protocol or path."
                >
                  <Input
                    id="shop-custom-domain"
                    value={form.customDomain}
                    onChange={(event) => {
                      setField('customDomain', event.target.value)
                      if (!event.target.value.trim()) setField('customDomainVerified', false)
                    }}
                    placeholder="cakes.yourbakery.com"
                  />
                </Field>
              </div>

              <div className="rounded-md border border-line/70 bg-sand/25 px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex gap-2.5">
                    <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                    <div>
                      <p className="text-[0.75rem] font-medium text-ink">Custom domain verification</p>
                      <p className="mt-1 max-w-lg text-[0.7rem] leading-relaxed text-muted">
                        Publish this TXT record with the bakery&apos;s DNS provider, then check it.
                        Saving a different domain resets verification.
                      </p>
                    </div>
                  </div>
                  <Badge tone={form.customDomainVerified ? 'success' : 'warning'}>
                    {form.customDomainVerified ? 'Verified' : 'Unverified'}
                  </Badge>
                </div>

                {domain?.record ? (
                  <dl className="mt-3 grid gap-2 rounded-sm border border-line/60 bg-canvas/70 p-3 sm:grid-cols-[7rem_1fr]">
                    <dt className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">Record</dt>
                    <dd className="font-mono text-[0.7rem] text-ink">
                      {domain.record.type} · {domain.record.host}
                    </dd>
                    <dt className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">Value</dt>
                    <dd className="flex items-start justify-between gap-2 font-mono text-[0.7rem] text-ink">
                      <span className="break-all">{domain.record.value}</span>
                      <button
                        type="button"
                        onClick={() => copyValue('value', domain.record.value)}
                        className="flex shrink-0 items-center gap-1 rounded-sm border border-line px-2 py-1 text-[0.58rem] uppercase tracking-[0.12em] text-muted transition-colors hover:border-ink hover:text-ink"
                      >
                        {copied === 'value' ? (
                          <Check className="size-3" aria-hidden="true" />
                        ) : (
                          <Copy className="size-3" aria-hidden="true" />
                        )}
                        {copied === 'value' ? 'Copied' : 'Copy'}
                      </button>
                    </dd>
                  </dl>
                ) : form.customDomain.trim() ? (
                  <p className="mt-3 text-[0.7rem] text-muted">
                    Save the custom domain to generate its verification record.
                  </p>
                ) : (
                  <p className="mt-3 text-[0.7rem] text-muted">
                    Add a custom domain above to generate a verification record.
                  </p>
                )}

                {canManage ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleVerifyDomain}
                      loading={verifying}
                      disabled={
                        verifying ||
                        form.customDomainVerified ||
                        !form.customDomain.trim() ||
                        form.customDomain.trim() !== (shop.customDomain ?? '')
                      }
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      Check DNS now
                    </Button>
                    {form.customDomain.trim() !== (shop.customDomain ?? '') ? (
                      <span className="text-[0.62rem] text-muted">Save the domain first.</span>
                    ) : null}
                    <span className="ml-auto flex items-center gap-2 text-[0.58rem] uppercase tracking-[0.12em] text-muted">
                      Manual override
                      <Toggle
                        checked={form.customDomainVerified}
                        onChange={(value) => setField('customDomainVerified', value)}
                        label="Mark custom domain verified manually"
                        disabled={!form.customDomain.trim()}
                      />
                    </span>
                  </div>
                ) : null}

                {verifyError ? (
                  <p className="mt-3 rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-[0.7rem] text-ink">
                    {verifyError}
                  </p>
                ) : null}
              </div>
            </fieldset>

            <fieldset className="space-y-4 border-t border-line/60 pt-5" disabled={!canManage}>
              <legend className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
                Status & owner
              </legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Shop status" htmlFor="shop-status" hint="Suspended and expired shops stay in the database but are blocked at tenant resolution.">
                  <Select
                    id="shop-status"
                    value={form.status}
                    onChange={(event) => setField('status', event.target.value)}
                  >
                    {SHOP_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Owner email" htmlFor="shop-owner-email" required>
                  <Input
                    id="shop-owner-email"
                    type="email"
                    value={form.ownerEmail}
                    onChange={(event) => setField('ownerEmail', event.target.value)}
                    required
                  />
                </Field>
                <Field label="Owner name" htmlFor="shop-owner-name" required>
                  <Input
                    id="shop-owner-name"
                    value={form.ownerName}
                    onChange={(event) => setField('ownerName', event.target.value)}
                    required
                  />
                </Field>
                <Field label="Owner phone" htmlFor="shop-owner-phone" optional>
                  <Input
                    id="shop-owner-phone"
                    value={form.ownerPhone}
                    onChange={(event) => setField('ownerPhone', event.target.value)}
                  />
                </Field>
              </div>
            </fieldset>
          </form>

          <section className="space-y-4 border-t border-line/60 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
                Subscription & entitlements
              </h3>
              {entitlements?.plan ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="info">{entitlements.plan.name}</Badge>
                  <Badge tone={entitlements.enabled ? 'success' : 'danger'}>
                    {entitlements.state}
                  </Badge>
                </div>
              ) : (
                <Badge tone="warning">No active plan</Badge>
              )}
            </div>

            {entitlements?.subscription ? (
              <p className="text-[0.7rem] text-muted">
                Current period ends {formatPlatformDate(entitlements.subscription.currentPeriodEnd)}
                {typeof entitlements.subscription.daysRemaining === 'number'
                  ? ` · ${entitlements.subscription.daysRemaining >= 0 ? `${entitlements.subscription.daysRemaining} days left` : 'in grace period'}`
                  : ''}
              </p>
            ) : (
              <p className="text-[0.7rem] text-muted">
                This bakery has no live subscription, so plan features and limits are off until a
                plan is assigned.
              </p>
            )}

            <div className="flex flex-wrap gap-1.5">
              {enabledFeatures.length ? (
                enabledFeatures.map((feature) => (
                  <Badge key={feature.key} tone="champagne">
                    {feature.label}
                  </Badge>
                ))
              ) : (
                <span className="text-[0.7rem] text-muted">No plan features enabled.</span>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-sm border border-line/60 bg-sand/20 p-3 sm:grid-cols-4">
              {catalog.limits.map((limit) => {
                const value = entitlements?.limits?.[limit.key] ?? 0
                const used = usageByLimit[limit.key] ?? 0
                return (
                  <div key={limit.key} className="min-w-0">
                    <dt className="truncate text-[0.54rem] uppercase tracking-[0.14em] text-muted">
                      {limit.label}
                    </dt>
                    <dd className="mt-1 text-[0.76rem] text-ink">
                      {Number(value) === -1 ? (
                        <span>
                          {used.toLocaleString('en-IN')} used · unlimited
                        </span>
                      ) : (
                        <span className={used >= Number(value) ? 'text-danger' : ''}>
                          {used.toLocaleString('en-IN')} / {Number(value).toLocaleString('en-IN')}{' '}
                          {limit.unit}
                        </span>
                      )}
                    </dd>
                  </div>
                )
              })}
            </dl>

            {canManage ? (
              <div className="space-y-4 rounded-sm border border-line/60 bg-canvas/30 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink">
                      Features for this bakery
                    </p>
                    <p className="mt-1 text-[0.68rem] leading-relaxed text-muted">
                      Overrides apply only to this shop. Leave a toggle matching the plan or reset
                      to use plan defaults.
                    </p>
                  </div>
                  {Object.keys(entitlements?.overrides?.features ?? {}).length > 0 ||
                  Object.keys(entitlements?.overrides?.limits ?? {}).length > 0 ? (
                    <Badge tone="info">Custom overrides</Badge>
                  ) : (
                    <Badge tone="neutral">Plan defaults</Badge>
                  )}
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {catalog.features.map((feature) => (
                    <div
                      key={feature.key}
                      className="flex items-start justify-between gap-3 rounded-sm border border-line/60 bg-paper px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[0.72rem] font-medium text-ink">{feature.label}</p>
                        <p className="mt-0.5 text-[0.62rem] leading-relaxed text-muted">
                          {feature.description}
                        </p>
                      </div>
                      <Toggle
                        checked={Boolean(entitlementDraft.features[feature.key])}
                        onChange={(value) => setDraftFeature(feature.key, value)}
                        label={`Enable ${feature.label} for this bakery`}
                        disabled={!entitlements?.enabled}
                      />
                    </div>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  {catalog.limits.map((limit) => (
                    <Field key={limit.key} label={limit.label} htmlFor={`shop-limit-${limit.key}`}>
                      <Input
                        id={`shop-limit-${limit.key}`}
                        type="number"
                        min={-1}
                        value={entitlementDraft.limits[limit.key] ?? 0}
                        disabled={!entitlements?.enabled}
                        onChange={(event) => setDraftLimit(limit.key, event.target.value)}
                      />
                    </Field>
                  ))}
                </div>
                <p className="text-[0.64rem] text-muted">Use −1 for unlimited. Limits are per month where the unit says so.</p>

                {!entitlements?.enabled ? (
                  <p className="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-[0.7rem] text-ink">
                    Assign an active plan before overriding features; an expired subscription keeps
                    all features off.
                  </p>
                ) : null}
                {entitlementError ? (
                  <p className="rounded-sm border border-danger/30 bg-danger/10 px-3 py-2 text-[0.7rem] text-ink">
                    {entitlementError}
                  </p>
                ) : null}
                {entitlementFeedback ? (
                  <p className="rounded-sm border border-success/30 bg-success/10 px-3 py-2 text-[0.7rem] text-ink">
                    {entitlementFeedback}
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => saveEntitlementOverrides(false)}
                    loading={savingEntitlements}
                    disabled={savingEntitlements || !entitlements?.enabled}
                  >
                    Save shop features
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => saveEntitlementOverrides(true)}
                    disabled={savingEntitlements}
                  >
                    Reset to plan
                  </Button>
                </div>
              </div>
            ) : null}

            {planError ? (
              <p className="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-[0.7rem] text-ink">
                {planError}
              </p>
            ) : null}
            {planFeedback ? (
              <p className="rounded-sm border border-success/30 bg-success/10 px-3 py-2 text-[0.7rem] text-ink">
                {planFeedback}
              </p>
            ) : null}

            {canManage ? (
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Change plan" htmlFor="shop-plan" className="min-w-52 flex-1">
                  <Select
                    id="shop-plan"
                    value={planCode}
                    onChange={(event) => setPlanCode(event.target.value)}
                  >
                    {planOptions.map((plan) => (
                      <option key={plan.code} value={plan.code}>
                        {plan.name} ·{' '}
                        {plan.priceMonthlyPaise === 0
                          ? 'Free'
                          : `₹${(plan.priceMonthlyPaise / 100).toLocaleString('en-IN')}/mo`}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleChangePlan}
                  loading={changingPlan}
                  disabled={
                    changingPlan ||
                    !planCode ||
                    (planCode === entitlements?.plan?.code && entitlements?.enabled)
                  }
                >
                  Apply plan
                </Button>
              </div>
            ) : null}
          </section>

          <section className="border-t border-line/60 pt-5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[0.6rem] font-medium uppercase tracking-[0.2em] text-brand">
                Recent platform activity
              </h3>
              <span className="text-[0.64rem] text-muted">Latest 8 entries</span>
            </div>
            {activity.length === 0 ? (
              <p className="mt-3 rounded-md border border-line/60 bg-sand/20 px-4 py-4 text-[0.74rem] text-muted">
                No platform actions recorded for this bakery yet.
              </p>
            ) : (
              <ol className="mt-3 divide-y divide-line/45 rounded-md border border-line/60">
                {activity.map((entry) => (
                  <li key={entry.id} className="flex items-start justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-[0.76rem] text-ink">{actionLabel(entry.action)}</p>
                      <p className="mt-0.5 truncate text-[0.66rem] text-muted">
                        {metadataSummary(entry.metadata) || entry.entity}
                        {entry.actor?.name ? ` · ${entry.actor.name}` : ' · system'}
                      </p>
                    </div>
                    <time
                      dateTime={entry.createdAt}
                      title={formatShortDate(new Date(entry.createdAt))}
                      className="shrink-0 text-[0.64rem] text-muted"
                    >
                      {relativeTime(entry.createdAt)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      ) : null}
    </Dialog>
  )
}
