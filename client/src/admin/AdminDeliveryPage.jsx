import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Clock3,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { formatINR } from '../design-system/utilities/money'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const EMPTY_FILTERS = { q: '', status: 'all' }

function toPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

function toRupees(paise) {
  return String(Math.round(Number(paise || 0) / 100))
}

function emptyZone() {
  return {
    pincode: '',
    area: '',
    feeRupees: '40',
    minOrderRupees: '300',
    freeAboveRupees: '',
    etaMinutes: '120',
    preparationLeadDays: '3',
    isActive: true,
  }
}

function formFromZone(zone) {
  if (!zone) return emptyZone()
  return {
    pincode: zone.pincode,
    area: zone.area,
    feeRupees: toRupees(zone.feePaise),
    minOrderRupees: toRupees(zone.minOrderPaise),
    freeAboveRupees: zone.freeAbovePaise == null ? '' : toRupees(zone.freeAbovePaise),
    etaMinutes: String(zone.etaMinutes),
    preparationLeadDays: String(zone.preparationLeadDays),
    isActive: zone.isActive,
  }
}

export function AdminDeliveryPage() {
  const { can } = useAdminAuth()
  const canManage = can('delivery.manage')
  const [zones, setZones] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [editing, setEditing] = useState(null)
  const [togglingId, setTogglingId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setZones(await adminApi.listDeliveryZones())
    } catch (loadError) {
      setError(loadError?.message || 'The delivery zones could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const filteredZones = useMemo(() => {
    const query = filters.q.trim().toLowerCase()
    return zones.filter((zone) => {
      if (filters.status === 'active' && !zone.isActive) return false
      if (filters.status === 'inactive' && zone.isActive) return false
      if (!query) return true
      return (
        zone.pincode.includes(query) ||
        zone.area.toLowerCase().includes(query)
      )
    })
  }, [zones, filters])

  const activeZones = zones.filter((zone) => zone.isActive)
  const lowestFee = activeZones.length
    ? Math.min(...activeZones.map((zone) => zone.feePaise))
    : null
  const freeZones = activeZones.filter((zone) => zone.freeAbovePaise != null).length
  const hasFilters = Boolean(filters.q.trim() || filters.status !== 'all')

  async function toggleZone(zone) {
    if (!canManage) return
    setTogglingId(zone.id)
    setError('')
    setFeedback('')
    try {
      const updated = await adminApi.updateDeliveryZone(zone.id, {
        isActive: !zone.isActive,
      })
      setZones((current) =>
        current.map((entry) => (entry.id === updated.id ? updated : entry)),
      )
      setFeedback(
        updated.isActive
          ? `${updated.pincode} is accepting delivery orders again.`
          : `${updated.pincode} has been paused for delivery.`,
      )
    } catch (toggleError) {
      setError(toggleError?.message || 'That delivery zone could not be updated.')
    } finally {
      setTogglingId('')
    }
  }

  function handleSaved(zone, created) {
    setFeedback(
      created
        ? `${zone.pincode} is now a delivery zone.`
        : `Delivery settings for ${zone.pincode} were updated.`,
    )
    setEditing(null)
    load()
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio desk</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Delivery
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Control which Pune PIN codes you deliver to, what each zone costs, and the notice needed
            before a delivery order can be placed. How many delivery orders fit in each time window,
            and the daily delivery cap, are set alongside the pickup windows.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {can('pickup.view') ? (
            <Button to="/admin/pickup" variant="outline" size="sm" icon={Clock3}>
              Windows & capacity
            </Button>
          ) : null}
          <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={load}>
            Refresh
          </Button>
          {canManage ? (
            <Button size="sm" icon={Plus} onClick={() => setEditing({ zone: null })}>
              Add zone
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <Notice tone="success" className="mt-6" title="Delivery updated">
          {feedback}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-6" title="Delivery update failed">
          {error}
        </Notice>
      ) : null}

      <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active zones" value={activeZones.length} hint="PIN codes live" />
        <Stat
          label="Lowest fee"
          value={lowestFee == null ? '—' : formatINR(lowestFee)}
          hint="Before free thresholds"
        />
        <Stat label="Free tiers" value={freeZones} hint="Zones with a threshold" />
        <Stat
          label="Covered PINs"
          value={zones.length}
          hint={`${zones.length - activeZones.length} paused`}
        />
      </dl>

      <div className="mt-7 rounded-md border border-line/75 bg-paper p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
          <Field label="Search zones" htmlFor="delivery-search">
            <span className="relative block">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="delivery-search"
                type="search"
                value={filters.q}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, q: event.target.value }))
                }
                placeholder="PIN code or area"
                className="pl-10"
              />
            </span>
          </Field>
          <Field label="Status" htmlFor="delivery-status">
            <Select
              id="delivery-status"
              value={filters.status}
              onChange={(event) =>
                setFilters((current) => ({ ...current, status: event.target.value }))
              }
            >
              <option value="all">All zones</option>
              <option value="active">Active only</option>
              <option value="inactive">Paused only</option>
            </Select>
          </Field>
        </div>
        {hasFilters && zones.length > 0 ? (
          <p className="mt-3 text-[0.68rem] text-muted">
            Showing {filteredZones.length} of {zones.length} zones.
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
        <div className="flex min-h-64 items-center justify-center">
          <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Loading delivery zones
          </div>
        </div>
      ) : !error && zones.length === 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={Truck}
            title="Delivery is not open yet"
            description="Add your first PIN-code zone to start offering local delivery. Until then, customers see studio pickup only."
            action={
              canManage ? (
                <Button icon={Plus} onClick={() => setEditing({ zone: null })}>
                  Add the first zone
                </Button>
              ) : null
            }
          />
        </div>
      ) : filteredZones.length === 0 ? (
        <div className="mt-6 rounded-md border border-line/75 bg-paper">
          <EmptyState
            icon={MapPin}
            title="No zones match"
            description="Try a different PIN code, area or status filter."
            action={
              <Button variant="outline" onClick={() => setFilters(EMPTY_FILTERS)}>
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 xl:grid-cols-2">
          {filteredZones.map((zone) => (
            <DeliveryZoneCard
              key={zone.id}
              zone={zone}
              canManage={canManage}
              busy={togglingId === zone.id}
              onEdit={() => setEditing({ zone })}
              onToggle={() => toggleZone(zone)}
            />
          ))}
        </ul>
      )}

      {editing ? (
        <DeliveryZoneDialog
          key={editing.zone?.id || 'new-zone'}
          zone={editing.zone}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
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

function DeliveryZoneCard({ zone, canManage, busy, onEdit, onToggle }) {
  return (
    <li className="rounded-md border border-line/75 bg-paper p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={zone.isActive ? 'success' : 'neutral'} dot>
              {zone.isActive ? 'Delivering' : 'Paused'}
            </Badge>
            <span className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">
              {zone.etaLabel}
            </span>
          </div>
          <p className="mt-3 font-display text-2xl leading-none text-ink">{zone.pincode}</p>
          <p className="mt-1 text-[0.8rem] text-muted">{zone.area}</p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {canManage ? (
            <Toggle
              checked={zone.isActive}
              onChange={onToggle}
              label={`${zone.isActive ? 'Pause' : 'Activate'} delivery for ${zone.pincode}`}
              disabled={busy}
            />
          ) : null}
          <Button variant="outline" size="sm" icon={Pencil} onClick={onEdit} disabled={busy}>
            Edit
          </Button>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line/55 pt-4 sm:grid-cols-4">
        <ZoneDetail label="Fee" value={zone.feePaise === 0 ? 'Free' : formatINR(zone.feePaise)} />
        <ZoneDetail label="Minimum" value={formatINR(zone.minOrderPaise)} />
        <ZoneDetail
          label="Free above"
          value={zone.freeAbovePaise == null ? '—' : formatINR(zone.freeAbovePaise)}
        />
        <ZoneDetail
          label="Notice"
          value={`${zone.preparationLeadDays} ${zone.preparationLeadDays === 1 ? 'day' : 'days'}`}
        />
      </dl>

      <p className="mt-4 flex items-start gap-2 text-[0.68rem] leading-relaxed text-muted">
        <Clock3 className="mt-0.5 size-3.5 shrink-0 text-brand" />
        Delivery windows follow the studio’s active booking windows, with an estimated{' '}
        {zone.etaLabel.toLowerCase()} on the road.
      </p>
    </li>
  )
}

function ZoneDetail({ label, value }) {
  return (
    <div>
      <dt className="text-[0.54rem] font-medium uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd className="mt-1 text-[0.78rem] font-medium tabular-nums text-ink">{value}</dd>
    </div>
  )
}

function DeliveryZoneDialog({ zone, onClose, onSaved }) {
  const [form, setForm] = useState(() => formFromZone(zone))
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const isEditing = Boolean(zone)

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
    if (saveError) setSaveError('')
  }

  function validate() {
    const next = {}
    if (!/^\d{6}$/.test(form.pincode.trim())) next.pincode = 'Use a 6-digit PIN code.'
    if (form.area.trim().length < 2) next.area = 'Name the area this zone covers.'
    if (form.feeRupees === '' || Number(form.feeRupees) < 0) next.feeRupees = 'Enter a fee of zero or more.'
    if (form.minOrderRupees === '' || Number(form.minOrderRupees) < 0) {
      next.minOrderRupees = 'Enter a minimum order of zero or more.'
    }
    if (form.freeAboveRupees !== '' && Number(form.freeAboveRupees) < 0) {
      next.freeAboveRupees = 'Enter a threshold of zero or more, or leave it blank.'
    }
    if (!Number.isInteger(Number(form.etaMinutes)) || Number(form.etaMinutes) < 15) {
      next.etaMinutes = 'Use at least 15 minutes.'
    }
    if (
      !Number.isInteger(Number(form.preparationLeadDays)) ||
      Number(form.preparationLeadDays) < 0 ||
      Number(form.preparationLeadDays) > 30
    ) {
      next.preparationLeadDays = 'Use a notice period between 0 and 30 days.'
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
      pincode: form.pincode.trim(),
      area: form.area.trim(),
      feePaise: toPaise(form.feeRupees),
      minOrderPaise: toPaise(form.minOrderRupees),
      freeAbovePaise: form.freeAboveRupees === '' ? null : toPaise(form.freeAboveRupees),
      etaMinutes: Number(form.etaMinutes),
      preparationLeadDays: Number(form.preparationLeadDays),
      isActive: form.isActive,
    }

    try {
      const saved = isEditing
        ? await adminApi.updateDeliveryZone(zone.id, payload)
        : await adminApi.createDeliveryZone(payload)
      onSaved(saved, !isEditing)
    } catch (error) {
      setSaveError(error?.message || 'The delivery zone could not be saved.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      size="md"
      onClose={submitting ? () => {} : onClose}
      title={isEditing ? `Edit ${zone.pincode}` : 'Add a delivery zone'}
      description="Set the PIN code, charge and notice period customers see at checkout."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="delivery-zone-form"
            size="sm"
            loading={submitting}
          >
            {isEditing ? 'Save zone' : 'Create zone'}
          </Button>
        </div>
      }
    >
      <form id="delivery-zone-form" onSubmit={submit} className="px-6 py-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="PIN code"
            htmlFor="delivery-pincode"
            required
            error={errors.pincode}
            errorId="delivery-pincode-error"
          >
            <Input
              id="delivery-pincode"
              inputMode="numeric"
              maxLength={6}
              value={form.pincode}
              onChange={(event) =>
                update('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="411001"
            />
          </Field>

          <Field
            label="Area covered"
            htmlFor="delivery-area"
            required
            error={errors.area}
            errorId="delivery-area-error"
          >
            <Input
              id="delivery-area"
              value={form.area}
              onChange={(event) => update('area', event.target.value)}
              placeholder="Koregaon Park, Camp"
            />
          </Field>

          <Field
            label="Delivery fee (₹)"
            htmlFor="delivery-fee"
            required
            error={errors.feeRupees}
            errorId="delivery-fee-error"
          >
            <Input
              id="delivery-fee"
              type="number"
              min="0"
              step="1"
              value={form.feeRupees}
              onChange={(event) => update('feeRupees', event.target.value)}
            />
          </Field>

          <Field
            label="Minimum order (₹)"
            htmlFor="delivery-minimum"
            required
            error={errors.minOrderRupees}
            errorId="delivery-minimum-error"
          >
            <Input
              id="delivery-minimum"
              type="number"
              min="0"
              step="1"
              value={form.minOrderRupees}
              onChange={(event) => update('minOrderRupees', event.target.value)}
            />
          </Field>

          <Field
            label="Free delivery above (₹)"
            htmlFor="delivery-free-above"
            optional
            error={errors.freeAboveRupees}
            errorId="delivery-free-above-error"
            hint="Leave blank if every delivery in this zone carries the fee."
          >
            <Input
              id="delivery-free-above"
              type="number"
              min="0"
              step="1"
              value={form.freeAboveRupees}
              onChange={(event) => update('freeAboveRupees', event.target.value)}
              placeholder="1500"
            />
          </Field>

          <Field
            label="Estimated travel time"
            htmlFor="delivery-eta"
            required
            error={errors.etaMinutes}
            errorId="delivery-eta-error"
            hint="Minutes from dispatch to the door."
          >
            <Input
              id="delivery-eta"
              type="number"
              min="15"
              max="1440"
              step="5"
              value={form.etaMinutes}
              onChange={(event) => update('etaMinutes', event.target.value)}
            />
          </Field>

          <Field
            label="Preparation notice"
            htmlFor="delivery-lead"
            required
            error={errors.preparationLeadDays}
            errorId="delivery-lead-error"
            hint="Days needed before delivery, within the studio booking window."
          >
            <Input
              id="delivery-lead"
              type="number"
              min="0"
              max="30"
              step="1"
              value={form.preparationLeadDays}
              onChange={(event) => update('preparationLeadDays', event.target.value)}
            />
          </Field>

          <div className="flex items-center justify-between gap-4 rounded-md border border-line/70 bg-sand/25 px-4 py-3 sm:col-span-2">
            <div>
              <p className="text-[0.7rem] font-medium text-ink">Accepting orders</p>
              <p className="mt-0.5 text-[0.66rem] text-muted">
                Pausing this zone keeps its settings but hides it from checkout.
              </p>
            </div>
            <Toggle
              checked={form.isActive}
              onChange={(next) => update('isActive', next)}
              label="Accept delivery orders in this zone"
            />
          </div>
        </div>

        {errors.freeAboveRupees ? null : (
          <p className="mt-4 rounded-sm bg-sand/45 px-3 py-2.5 text-[0.68rem] leading-relaxed text-muted">
            Checkout will show{' '}
            <span className="font-medium text-ink">
              {formatINR(toPaise(form.feeRupees || 0))} delivery
            </span>
            , a minimum order of{' '}
            <span className="font-medium text-ink">
              {formatINR(toPaise(form.minOrderRupees || 0))}
            </span>
            {form.freeAboveRupees
              ? ` and free delivery from ${formatINR(toPaise(form.freeAboveRupees))}.`
              : '.'}
          </p>
        )}

        {saveError ? (
          <p role="alert" className="mt-4 text-[0.74rem] text-danger">
            {saveError}
          </p>
        ) : null}
      </form>
    </Dialog>
  )
}
