import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarDays,
  Check,
  Clock3,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { formatINR } from '../design-system/utilities/money'
import { assetUrl } from '../storefront/lib/api'
import { prepareReferenceImage } from '../storefront/lib/imageUpload'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const DAYS = [
  { value: 0, short: 'Sun', label: 'Sunday' },
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
]

const CHECKOUT_MODES = [
  {
    value: 'PICKUP_ONLY',
    label: 'Pickup only',
    description: 'Customers collect from your kitchen. Best for home bakeries without delivery.',
    icon: Store,
  },
  {
    value: 'DELIVERY_ONLY',
    label: 'Delivery only',
    description: 'Every order is delivered to a configured zone. No studio pickup.',
    icon: Truck,
  },
  {
    value: 'BOTH',
    label: 'Pickup and delivery',
    description: 'Customers choose at checkout. Delivery zones and fees still apply.',
    icon: ShoppingBag,
  },
]

const TABS = [
  { id: 'profile', label: 'Profile', icon: Store },
  { id: 'hours', label: 'Hours & holidays', icon: Clock3 },
  { id: 'checkout', label: 'Checkout', icon: ShoppingBag },
  { id: 'customCake', label: 'Custom cakes', icon: Sparkles },
  { id: 'payments', label: 'Payments', icon: Wallet },
]

function toRupees(paise) {
  return String(Number((Number(paise || 0) / 100).toFixed(2)))
}

function toPaise(value) {
  return Math.round(Number(value || 0) * 100)
}

function minuteToTime(minute) {
  const safe = Math.max(0, Math.min(24 * 60, Number(minute) || 0))
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

function timeToMinute(value) {
  const [hours, minutes] = String(value || '0:0').split(':').map(Number)
  return Math.min(1440, Math.max(0, (hours || 0) * 60 + (minutes || 0)))
}

function timeLabel(minute) {
  const safe = Math.max(0, Math.min(1440, Number(minute) || 0))
  const hours = Math.floor(safe / 60)
  const suffix = hours >= 12 ? 'pm' : 'am'
  const displayHour = hours % 12 === 0 ? 12 : hours % 12
  return `${displayHour}:${String(safe % 60).padStart(2, '0')} ${suffix}`
}

function formatHolidayDate(iso) {
  if (!iso) return '—'
  const [year, month, day] = iso.split('-').map(Number)
  if (!year || !month || !day) return iso
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function todayISO() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function toForm(shop) {
  const scheduling = shop?.scheduling ?? {}
  const hours = shop?.hours ?? {}
  const location = shop?.location ?? {}
  const contact = shop?.contact ?? {}
  const payment = shop?.payment ?? {}
  const checkout = shop?.checkout ?? {}
  return {
    name: shop?.name ?? '',
    description: shop?.description ?? '',
    phone: contact.phone ?? '',
    whatsapp: contact.whatsapp ?? '',
    email: contact.email ?? '',
    logoUrl: shop?.logoUrl ?? '',
    bannerUrl: shop?.bannerUrl ?? '',
    address: location.address ?? '',
    mapsUrl: location.mapsUrl ?? '',
    pickupLocation: location.pickupLocation ?? '',
    pickupInstructions: location.pickupInstructions ?? '',
    instagram: shop?.socialLinks?.instagram ?? '',
    facebook: shop?.socialLinks?.facebook ?? '',
    website: shop?.socialLinks?.website ?? '',
    timezone: shop?.timezone ?? 'Asia/Kolkata',
    currency: shop?.currency ?? 'INR',
    workingDays: hours.workingDays ?? scheduling.workingDays ?? [0, 2, 3, 4, 5, 6],
    openingMinute: hours.openingMinute ?? scheduling.openingMinute ?? 540,
    closingMinute: hours.closingMinute ?? scheduling.closingMinute ?? 1260,
    checkoutMode: checkout.checkoutMode ?? 'PICKUP_ONLY',
    minimumOrder: toRupees(checkout.minimumOrderPaise ?? scheduling.minimumOrderPaise),
    preparationLeadDays: checkout.preparationLeadDays ?? scheduling.preparationLeadDays ?? 3,
    maxAdvanceDays: checkout.maxAdvanceDays ?? scheduling.maxAdvanceDays ?? 21,
    cancellationHours: checkout.cancellationHours ?? scheduling.cancellationHours ?? 48,
    cancellationPolicy:
      checkout.cancellationPolicy ?? scheduling.cancellationPolicy ?? '',
    customCakeRequestsEnabled:
      checkout.customCakeRequestsEnabled ?? scheduling.customCakeRequestsEnabled ?? true,
    advancePercent: shop?.advancePercent ?? 30,
    minAdvance: toRupees(shop?.minAdvancePaise),
    allowFullPayment: shop?.allowFullPayment ?? true,
    paymentProofRequired: shop?.paymentProofRequired ?? true,
    upiId: payment.upiId ?? '',
    upiName: payment.upiName ?? '',
    customCake: {
      occasions: shop?.customCake?.occasions ?? [
        { value: 'Birthday', hint: 'Milestones, candles, a favourite person.' },
      ],
      servings: shop?.customCake?.servings ?? [
        { value: 10, label: '10', hint: '4–5" round' },
      ],
      shapes: shop?.customCake?.shapes ?? [
        { value: 'Round', meta: 'Soft, classic, endlessly versatile.' },
      ],
      flavours: shop?.customCake?.flavours ?? [
        { value: 'Chocolate', meta: 'Single-origin cocoa and dark ganache.' },
      ],
      sizes: shop?.customCake?.sizes ?? [
        { value: '0.5 kg', meta: 'Serves 4–6', note: 'A small, considered cake.' },
      ],
      themes: shop?.customCake?.themes ?? [
        { value: 'Garden romance', meta: 'Soft petals, garden roses, a little wildness.', image: '' },
      ],
      colours: shop?.customCake?.colours ?? [{ name: 'Ivory', hex: '#F7F2EA' }],
      leadDays: shop?.customCake?.leadDays ?? 3,
      budgetMin: toRupees(shop?.customCake?.budgetMinPaise ?? 200000),
      budgetMax: toRupees(shop?.customCake?.budgetMaxPaise ?? 350000),
    },
  }
}

function normalizeDays(days) {
  return [...new Set((days ?? []).map(Number))]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b)
}

function SectionCard({ title, description, children, className }) {
  return (
    <section className={cn('rounded-md border border-line/75 bg-paper p-5 sm:p-6', className)}>
      <div className="max-w-2xl">
        <h2 className="font-display text-xl text-ink">{title}</h2>
        {description ? (
          <p className="mt-1.5 text-[0.8rem] leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  )
}

function SettingRow({ title, description, children }) {
  return (
    <div className="flex items-start justify-between gap-5 border-t border-line/60 py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="max-w-xl">
        <p className="text-[0.82rem] font-medium text-ink">{title}</p>
        <p className="mt-1 text-[0.74rem] leading-relaxed text-muted">{description}</p>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  )
}

function ImageField({ label, hint, url, uploading, onPick }) {
  const inputRef = useRef(null)
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
          {label}
        </span>
        <span className="text-[0.68rem] text-muted/70">Optional</span>
      </div>
      <div className="mt-2 flex items-center gap-4">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line/75 bg-sand/40">
          {url ? (
            <img src={assetUrl(url)} alt="" className="size-full object-cover" />
          ) : (
            <ImagePlus className="size-5 text-muted" aria-hidden="true" />
          )}
        </span>
        <div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) onPick(file)
            }}
          />
          <Button
            variant="outline"
            size="sm"
            loading={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {url ? 'Replace image' : 'Upload image'}
          </Button>
          <p className="mt-2 text-[0.7rem] leading-relaxed text-muted">{hint}</p>
        </div>
      </div>
    </div>
  )
}

export function AdminSettingsPage() {
  const { can } = useAdminAuth()
  const canManage = can('settings.manage')
  const [shop, setShop] = useState(null)
  const [holidays, setHolidays] = useState([])
  const [form, setForm] = useState(null)
  const [baseline, setBaseline] = useState(null)
  const [tab, setTab] = useState('profile')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [formError, setFormError] = useState('')
  const [uploading, setUploading] = useState('')
  const [holidayForm, setHolidayForm] = useState({ date: '', label: '' })
  const [holidayBusy, setHolidayBusy] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await adminApi.getShop()
      if (!data?.shop) throw new Error('That bakery could not be found.')
      setShop(data.shop)
      setHolidays(data.shop.holidays ?? [])
      const next = toForm(data.shop)
      setForm(next)
      setBaseline(next)
    } catch (loadError) {
      setError(loadError?.message || 'The bakery settings could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const dirty = useMemo(
    () => Boolean(form && baseline) && JSON.stringify(form) !== JSON.stringify(baseline),
    [form, baseline],
  )

  const hoursLabel = useMemo(() => {
    if (!form) return ''
    const names = normalizeDays(form.workingDays).map(
      (day) => DAYS.find((entry) => entry.value === day)?.short ?? '',
    )
    return `${names.join(', ') || 'Closed'} · ${timeLabel(form.openingMinute)} – ${timeLabel(
      form.closingMinute,
    )}`
  }, [form])

  function update(patch) {
    setForm((current) => ({ ...current, ...patch }))
    setFeedback('')
  }

  function updateCustomCake(patch) {
    update({ customCake: { ...form.customCake, ...patch } })
  }

  function toggleDay(day) {
    const days = normalizeDays(form.workingDays)
    if (days.includes(day)) {
      if (days.length === 1) {
        setFormError('Keep at least one working day open.')
        return
      }
      update({ workingDays: days.filter((entry) => entry !== day) })
    } else {
      update({ workingDays: normalizeDays([...days, day]) })
    }
    setFormError('')
  }

  async function uploadImage(kind, file) {
    setUploading(kind)
    setFormError('')
    setFeedback('')
    try {
      const prepared = await prepareReferenceImage(file)
      const updated = await adminApi.uploadShopImage(kind, prepared.dataUrl)
      if (updated) {
        const field = kind === 'banner' ? 'bannerUrl' : 'logoUrl'
        setShop((current) => ({ ...current, [field]: updated[field] }))
        setForm((current) => ({ ...current, [field]: updated[field] ?? '' }))
        setBaseline((current) => ({ ...current, [field]: updated[field] ?? '' }))
      }
      setFeedback(`${kind === 'banner' ? 'Banner' : 'Logo'} updated.`)
    } catch (uploadError) {
      setFormError(uploadError?.message || 'That image could not be uploaded.')
    } finally {
      setUploading('')
    }
  }

  function validate() {
    if (form.name.trim().length < 2) return 'Give the bakery a name of at least two characters.'
    if (form.openingMinute >= form.closingMinute) {
      return 'Closing time must be later than opening time.'
    }
    if (Number(form.preparationLeadDays) > Number(form.maxAdvanceDays)) {
      return 'Preparation lead days cannot be longer than the maximum advance booking window.'
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'Enter a valid email address, or leave the field empty.'
    }
    if (form.mapsUrl.trim() && !/^https?:\/\//i.test(form.mapsUrl.trim())) {
      return 'The Google Maps link should start with http:// or https://.'
    }
    if (form.customCake) {
      const clean = (list) => (list ?? []).filter((entry) => String(entry.value ?? '').trim())
      if (clean(form.customCake.occasions).length === 0) {
        return 'Add at least one occasion for the custom cake brief.'
      }
      if (clean(form.customCake.servings).length === 0) {
        return 'Add at least one guest option for the custom cake brief.'
      }
      if (clean(form.customCake.shapes).length === 0) {
        return 'Add at least one shape direction.'
      }
      if (clean(form.customCake.flavours).length === 0) {
        return 'Add at least one flavour direction.'
      }
      if (clean(form.customCake.sizes).length === 0) {
        return 'Add at least one cake size.'
      }
      if (clean(form.customCake.themes).length === 0) {
        return 'Add at least one starting mood.'
      }
      if ((form.customCake.colours ?? []).every((entry) => !String(entry.name ?? '').trim())) {
        return 'Add at least one palette colour.'
      }
      const badHex = (form.customCake.colours ?? []).some(
        (entry) =>
          String(entry.name ?? '').trim() &&
          !/^#[0-9a-fA-F]{6}$/.test(String(entry.hex ?? '').trim()),
      )
      if (badHex) return 'Palette colours need a six-digit hex code, such as #E7C6C2.'
      if (toPaise(form.customCake.budgetMin) > toPaise(form.customCake.budgetMax)) {
        return 'The starting custom cake budget cannot exceed the top of the range.'
      }
    }
    return ''
  }

  async function save() {
    const invalid = validate()
    if (invalid) {
      setFormError(invalid)
      toast.error('Some settings need attention', { description: invalid })
      return
    }
    setSaving(true)
    setError('')
    setFormError('')
    setFeedback('')
    try {
      const updated = await adminApi.updateShop({
        name: form.name.trim(),
        description: form.description.trim(),
        phone: form.phone.trim(),
        whatsapp: form.whatsapp.trim(),
        email: form.email.trim(),
        logoUrl: form.logoUrl,
        bannerUrl: form.bannerUrl,
        address: form.address.trim(),
        mapsUrl: form.mapsUrl.trim(),
        pickupLocation: form.pickupLocation.trim(),
        pickupInstructions: form.pickupInstructions.trim(),
        socialLinks: {
          instagram: form.instagram.trim(),
          facebook: form.facebook.trim(),
          website: form.website.trim(),
        },
        timezone: form.timezone,
        currency: form.currency,
        workingDays: normalizeDays(form.workingDays),
        openingMinute: Number(form.openingMinute),
        closingMinute: Number(form.closingMinute),
        checkoutMode: form.checkoutMode,
        minimumOrderPaise: toPaise(form.minimumOrder),
        preparationLeadDays: Number(form.preparationLeadDays),
        maxAdvanceDays: Number(form.maxAdvanceDays),
        cancellationHours: Number(form.cancellationHours),
        cancellationPolicy: form.cancellationPolicy.trim(),
        customCakeRequestsEnabled: form.customCakeRequestsEnabled,
        advancePercent: Number(form.advancePercent),
        minAdvancePaise: toPaise(form.minAdvance),
        allowFullPayment: form.allowFullPayment,
        paymentProofRequired: form.paymentProofRequired,
        upiId: form.upiId.trim(),
        upiName: form.upiName.trim(),
        customCake: {
          occasions: (form.customCake.occasions ?? [])
            .map((entry) => ({ value: entry.value.trim(), hint: (entry.hint ?? '').trim() }))
            .filter((entry) => entry.value),
          servings: (form.customCake.servings ?? [])
            .map((entry) => ({
              value: Number(entry.value) || 0,
              label: String(entry.label || entry.value || '').trim(),
              hint: (entry.hint ?? '').trim(),
            }))
            .filter((entry) => entry.value > 0),
          shapes: (form.customCake.shapes ?? [])
            .map((entry) => ({ value: entry.value.trim(), meta: (entry.meta ?? '').trim() }))
            .filter((entry) => entry.value),
          flavours: (form.customCake.flavours ?? [])
            .map((entry) => ({ value: entry.value.trim(), meta: (entry.meta ?? '').trim() }))
            .filter((entry) => entry.value),
          sizes: (form.customCake.sizes ?? [])
            .map((entry) => ({
              value: entry.value.trim(),
              meta: (entry.meta ?? '').trim(),
              note: (entry.note ?? '').trim(),
            }))
            .filter((entry) => entry.value),
          themes: (form.customCake.themes ?? [])
            .map((entry) => ({
              value: entry.value.trim(),
              meta: (entry.meta ?? '').trim(),
              image: (entry.image ?? '').trim(),
            }))
            .filter((entry) => entry.value),
          colours: (form.customCake.colours ?? [])
            .map((entry) => ({
              name: entry.name.trim(),
              hex: (entry.hex ?? '').trim().toUpperCase(),
            }))
            .filter((entry) => entry.name),
          leadDays: Number(form.customCake.leadDays) || 0,
          budgetMinPaise: toPaise(form.customCake.budgetMin),
          budgetMaxPaise: toPaise(form.customCake.budgetMax),
        },
      })
      if (updated) {
        setShop(updated)
        setHolidays(updated.holidays ?? holidays)
        const next = toForm(updated)
        setForm(next)
        setBaseline(next)
      }
      setFeedback('Bakery settings saved. The storefront and checkout now use these rules.')
      toast.success('Bakery settings saved')
    } catch (saveError) {
      const message = saveError?.message || 'The settings could not be saved.'
      setError(message)
      toast.error('Settings were not saved', { description: message })
    } finally {
      setSaving(false)
    }
  }

  async function addHoliday() {
    if (!holidayForm.date) {
      setFormError('Choose the date you want to close.')
      return
    }
    setHolidayBusy('add')
    setFormError('')
    setFeedback('')
    try {
      const holiday = await adminApi.addShopHoliday({
        date: holidayForm.date,
        label: holidayForm.label.trim(),
      })
      if (holiday) {
        setHolidays((current) =>
          [...current, holiday].sort((a, b) => a.date.localeCompare(b.date)),
        )
      }
      setHolidayForm({ date: '', label: '' })
      setFeedback('Holiday added. It is blocked at checkout immediately.')
    } catch (holidayError) {
      setFormError(holidayError?.message || 'That holiday could not be added.')
    } finally {
      setHolidayBusy('')
    }
  }

  async function removeHoliday(id) {
    setHolidayBusy(id)
    setFormError('')
    setFeedback('')
    try {
      await adminApi.removeShopHoliday(id)
      setHolidays((current) => current.filter((holiday) => holiday.id !== id))
      setFeedback('Holiday removed. Those dates are bookable again.')
    } catch (holidayError) {
      setFormError(holidayError?.message || 'That holiday could not be removed.')
    } finally {
      setHolidayBusy('')
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-3 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Opening the studio book
        </div>
      </div>
    )
  }

  if (!form) {
    return (
      <Container>
        <Notice tone="warning" className="mt-8" title="Settings unavailable">
          {error || 'The bakery settings could not be loaded.'}
        </Notice>
        <Button variant="outline" size="sm" icon={RefreshCw} className="mt-4" onClick={load}>
          Try again
        </Button>
      </Container>
    )
  }

  return (
    <Container>
      <header className="flex flex-col gap-5 border-b border-line/60 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Eyebrow rule>The studio book</Eyebrow>
          <h1 className="mt-4 font-display text-[clamp(2rem,3.4vw,2.75rem)] leading-[1.05] text-ink">
            Bakery settings
          </h1>
          <p className="mt-3 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Your profile, opening hours and checkout rules. Everything here is enforced on the
            server, so the storefront and payment flow always agree.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge tone="outline">{shop?.checkout?.checkoutMode?.replaceAll('_', ' ') ?? 'PICKUP ONLY'}</Badge>
            <Badge tone="neutral">{hoursLabel}</Badge>
            <Badge tone="neutral">{form.timezone}</Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" icon={RefreshCw} onClick={load} disabled={saving}>
            Refresh
          </Button>
          <Button
            size="sm"
            icon={Save}
            loading={saving}
            disabled={!canManage || !dirty}
            onClick={save}
          >
            {dirty ? 'Save changes' : 'All saved'}
          </Button>
        </div>
      </header>

      {!canManage ? (
        <Notice tone="neutral" className="mt-6" title="Read only">
          Your role can view the bakery profile but not change it. Ask the owner for settings
          access.
        </Notice>
      ) : null}

      {feedback ? (
        <Notice tone="success" className="mt-5" title="Saved">
          {feedback}
        </Notice>
      ) : null}

      {formError ? (
        <Notice tone="warning" className="mt-5" title="Check this">
          {formError}
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="warning" className="mt-5" title="Settings unavailable">
          {error}
        </Notice>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-1 border-b border-line/70">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-current={tab === id ? 'page' : undefined}
            className={cn(
              'inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-[0.7rem] font-medium uppercase tracking-[0.12em] transition-colors',
              tab === id
                ? 'border-brand text-ink'
                : 'border-transparent text-muted hover:text-ink',
            )}
          >
            <Icon className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-5 pb-16">
        {tab === 'profile' ? (
          <>
            <SectionCard
              title="Bakery profile"
              description="The name and story customers see on the storefront, order pages and receipts."
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Bakery name" htmlFor="settings-name" required>
                  <Input
                    id="settings-name"
                    value={form.name}
                    onChange={(event) => update({ name: event.target.value })}
                    maxLength={100}
                  />
                </Field>
                <Field
                  label="Email"
                  htmlFor="settings-email"
                  hint="Order confirmations and customer replies land here."
                >
                  <Input
                    id="settings-email"
                    type="email"
                    value={form.email}
                    onChange={(event) => update({ email: event.target.value })}
                  />
                </Field>
                <Field label="Contact number" htmlFor="settings-phone">
                  <Input
                    id="settings-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(event) => update({ phone: event.target.value })}
                    placeholder="+91 98765 43210"
                  />
                </Field>
                <Field
                  label="WhatsApp number"
                  htmlFor="settings-whatsapp"
                  hint="Powers the storefront WhatsApp button, footer and contact links."
                >
                  <Input
                    id="settings-whatsapp"
                    type="tel"
                    value={form.whatsapp}
                    onChange={(event) => update({ whatsapp: event.target.value })}
                    placeholder="+91 98765 43210"
                  />
                </Field>
                <Field
                  label="Short description"
                  htmlFor="settings-description"
                  className="sm:col-span-2"
                  hint="Two or three lines about what you bake and how you work."
                >
                  <Textarea
                    id="settings-description"
                    rows={3}
                    value={form.description}
                    onChange={(event) => update({ description: event.target.value })}
                    maxLength={600}
                  />
                </Field>
              </div>

              <div className="mt-6 grid gap-6 border-t border-line/60 pt-6 sm:grid-cols-2">
                <ImageField
                  label="Logo"
                  hint="A square mark, shown in the header and on receipts."
                  url={form.logoUrl}
                  uploading={uploading === 'logo'}
                  onPick={(file) => uploadImage('logo', file)}
                />
                <ImageField
                  label="Banner"
                  hint="A wide photo for the storefront hero. JPG, PNG or WebP."
                  url={form.bannerUrl}
                  uploading={uploading === 'banner'}
                  onPick={(file) => uploadImage('banner', file)}
                />
              </div>
            </SectionCard>

            <SectionCard
              title="Studio location"
              description="Shown in the storefront footer, contact page, directions links and order pickup details."
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="Full address"
                  htmlFor="settings-address"
                  className="sm:col-span-2"
                  hint="Shown publicly in the footer, contact page and order pickup details."
                >
                  <Textarea
                    id="settings-address"
                    rows={2}
                    value={form.address}
                    onChange={(event) => update({ address: event.target.value })}
                    maxLength={300}
                  />
                </Field>
                <Field
                  label="Google Maps link"
                  htmlFor="settings-maps"
                  className="sm:col-span-2"
                  hint="Paste the share link from Google Maps."
                >
                  <Input
                    id="settings-maps"
                    type="url"
                    value={form.mapsUrl}
                    onChange={(event) => update({ mapsUrl: event.target.value })}
                    placeholder="https://maps.app.goo.gl/..."
                  />
                </Field>
                <Field
                  label="Pickup area"
                  htmlFor="settings-pickup-area"
                  hint="A neighbourhood label such as Bandra West."
                >
                  <Input
                    id="settings-pickup-area"
                    value={form.pickupLocation}
                    onChange={(event) => update({ pickupLocation: event.target.value })}
                    maxLength={120}
                  />
                </Field>
                <Field label="Pickup instructions" htmlFor="settings-pickup-instructions">
                  <Input
                    id="settings-pickup-instructions"
                    value={form.pickupInstructions}
                    onChange={(event) => update({ pickupInstructions: event.target.value })}
                    placeholder="Ring the bell twice, first floor."
                    maxLength={600}
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard
              title="Storefront links"
              description="Optional social profiles shown in the footer. Leave a field empty to hide it."
            >
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="Instagram" htmlFor="settings-instagram">
                  <Input
                    id="settings-instagram"
                    value={form.instagram}
                    onChange={(event) => update({ instagram: event.target.value })}
                    placeholder="https://instagram.com/..."
                  />
                </Field>
                <Field label="Facebook" htmlFor="settings-facebook">
                  <Input
                    id="settings-facebook"
                    value={form.facebook}
                    onChange={(event) => update({ facebook: event.target.value })}
                    placeholder="https://facebook.com/..."
                  />
                </Field>
                <Field label="Website" htmlFor="settings-website">
                  <Input
                    id="settings-website"
                    value={form.website}
                    onChange={(event) => update({ website: event.target.value })}
                    placeholder="https://..."
                  />
                </Field>
              </div>
            </SectionCard>
          </>
        ) : null}

        {tab === 'hours' ? (
          <>
            <SectionCard
              title="Working days and hours"
              description="Pickup and delivery dates are only offered on open days. Monday rest is the default for home bakeries."
            >
              <div>
                <p className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
                  Open on
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {DAYS.map((day) => {
                    const active = form.workingDays.includes(day.value)
                    return (
                      <button
                        key={day.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleDay(day.value)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[0.72rem] transition-colors',
                          active
                            ? 'border-ink bg-ink text-canvas'
                            : 'border-line text-muted hover:border-ink hover:text-ink',
                        )}
                      >
                        {active ? <Check className="size-3" aria-hidden="true" /> : null}
                        {day.short}
                        <span className="sr-only">{day.label}</span>
                      </button>
                    )
                  })}
                </div>
                <p className="mt-3 text-[0.74rem] text-muted">{hoursLabel}</p>
              </div>

              <div className="mt-6 grid gap-5 border-t border-line/60 pt-6 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Opens at" htmlFor="settings-opens">
                  <Input
                    id="settings-opens"
                    type="time"
                    value={minuteToTime(form.openingMinute)}
                    onChange={(event) =>
                      update({ openingMinute: timeToMinute(event.target.value) })
                    }
                  />
                </Field>
                <Field label="Closes at" htmlFor="settings-closes">
                  <Input
                    id="settings-closes"
                    type="time"
                    value={minuteToTime(form.closingMinute)}
                    onChange={(event) =>
                      update({ closingMinute: timeToMinute(event.target.value) })
                    }
                  />
                </Field>
                <Field
                  label="Time zone"
                  htmlFor="settings-timezone"
                  hint="Used to decide what “today” means for orders."
                >
                  <Select
                    id="settings-timezone"
                    value={form.timezone}
                    onChange={(event) => update({ timezone: event.target.value })}
                  >
                    <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                    <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                    <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
                    <option value="Europe/London">Europe/London</option>
                    <option value="America/New_York">America/New_York</option>
                  </Select>
                </Field>
                <Field label="Currency" htmlFor="settings-currency" hint="Pricing is stored in INR.">
                  <Select
                    id="settings-currency"
                    value={form.currency}
                    onChange={(event) => update({ currency: event.target.value })}
                  >
                    <option value="INR">INR · Indian rupee</option>
                  </Select>
                </Field>
              </div>
            </SectionCard>

            <SectionCard
              title="Holidays"
              description="Close the studio for a festival or a family day. Those dates disappear from checkout straight away."
            >
              <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end">
                <Field label="Date" htmlFor="holiday-date">
                  <Input
                    id="holiday-date"
                    type="date"
                    min={todayISO()}
                    value={holidayForm.date}
                    onChange={(event) =>
                      setHolidayForm((current) => ({ ...current, date: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Label" htmlFor="holiday-label" optional>
                  <Input
                    id="holiday-label"
                    value={holidayForm.label}
                    onChange={(event) =>
                      setHolidayForm((current) => ({ ...current, label: event.target.value }))
                    }
                    placeholder="Diwali, family wedding…"
                    maxLength={80}
                  />
                </Field>
                <Button
                  variant="outline"
                  size="sm"
                  icon={Plus}
                  loading={holidayBusy === 'add'}
                  disabled={!canManage}
                  onClick={addHoliday}
                >
                  Add holiday
                </Button>
              </div>

              <div className="mt-6 border-t border-line/60 pt-5">
                {holidays.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-sm border border-dashed border-line px-4 py-6 text-[0.8rem] text-muted">
                    <CalendarDays className="size-4 text-brand" aria-hidden="true" />
                    No holidays yet. Every working day is bookable.
                  </div>
                ) : (
                  <ul className="divide-y divide-line/60">
                    {holidays.map((holiday) => (
                      <li
                        key={holiday.id}
                        className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                      >
                        <div>
                          <p className="text-[0.82rem] font-medium text-ink">
                            {formatHolidayDate(holiday.date)}
                          </p>
                          <p className="mt-0.5 text-[0.72rem] text-muted">
                            {holiday.label || 'Studio closed'}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          loading={holidayBusy === holiday.id}
                          disabled={!canManage}
                          onClick={() => removeHoliday(holiday.id)}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </SectionCard>
          </>
        ) : null}

        {tab === 'checkout' ? (
          <>
            <SectionCard
              title="Checkout mode"
              description="Pickup is the default for a home-based bakery. Delivery rules are still managed under Delivery zones."
            >
              <div className="grid gap-3 lg:grid-cols-3">
                {CHECKOUT_MODES.map((mode) => {
                  const active = form.checkoutMode === mode.value
                  const Icon = mode.icon
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => update({ checkoutMode: mode.value })}
                      className={cn(
                        'rounded-md border p-4 text-left transition-colors',
                        active
                          ? 'border-ink bg-sand/45'
                          : 'border-line/75 hover:border-ink/50 hover:bg-sand/20',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <Icon
                          className={cn('size-4', active ? 'text-brand' : 'text-muted')}
                          strokeWidth={1.7}
                          aria-hidden="true"
                        />
                        {active ? <Badge tone="success">Live</Badge> : null}
                      </span>
                      <p className="mt-3 text-[0.86rem] font-medium text-ink">{mode.label}</p>
                      <p className="mt-1.5 text-[0.74rem] leading-relaxed text-muted">
                        {mode.description}
                      </p>
                    </button>
                  )
                })}
              </div>
            </SectionCard>

            <SectionCard
              title="Order rules"
              description="How much notice you need, how far ahead customers can book, and when pickup can happen."
            >
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                <Field
                  label="Minimum order"
                  htmlFor="settings-minimum-order"
                  hint="Merchandise subtotal before delivery."
                >
                  <Input
                    id="settings-minimum-order"
                    type="number"
                    min="0"
                    step="50"
                    value={form.minimumOrder}
                    onChange={(event) => update({ minimumOrder: event.target.value })}
                  />
                </Field>
                <Field
                  label="Preparation lead days"
                  htmlFor="settings-lead"
                  hint="Earliest bookable date."
                >
                  <Input
                    id="settings-lead"
                    type="number"
                    min="0"
                    max="30"
                    value={form.preparationLeadDays}
                    onChange={(event) => update({ preparationLeadDays: event.target.value })}
                  />
                </Field>
                <Field
                  label="Book ahead up to"
                  htmlFor="settings-advance"
                  hint="Days into the future."
                >
                  <Input
                    id="settings-advance"
                    type="number"
                    min="1"
                    max="90"
                    value={form.maxAdvanceDays}
                    onChange={(event) => update({ maxAdvanceDays: event.target.value })}
                  />
                </Field>
                <Field
                  label="Cancellation window"
                  htmlFor="settings-cancellation-hours"
                  hint="Hours before pickup."
                >
                  <Input
                    id="settings-cancellation-hours"
                    type="number"
                    min="0"
                    max="720"
                    value={form.cancellationHours}
                    onChange={(event) => update({ cancellationHours: event.target.value })}
                  />
                </Field>
                <Field
                  label="Cancellation policy"
                  htmlFor="settings-cancellation-policy"
                  className="sm:col-span-2 lg:col-span-4"
                  hint="Shown on the checkout and policies pages."
                >
                  <Textarea
                    id="settings-cancellation-policy"
                    rows={2}
                    value={form.cancellationPolicy}
                    onChange={(event) => update({ cancellationPolicy: event.target.value })}
                    placeholder="Cancellations more than 48 hours before pickup are refunded in full."
                    maxLength={600}
                  />
                </Field>
              </div>

              <div className="mt-5 border-t border-line/60 pt-5">
                <SettingRow
                  title="Custom cake requests"
                  description="Let customers send a brief and reference photos for bespoke cakes."
                >
                  <Toggle
                    checked={form.customCakeRequestsEnabled}
                    onChange={(value) => update({ customCakeRequestsEnabled: value })}
                    label="Custom cake requests"
                  />
                </SettingRow>
              </div>
            </SectionCard>

            <SectionCard
              title="What customers see at checkout"
              description="A quick read of the rules currently in force."
            >
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: 'Fulfilment',
                    value:
                      form.checkoutMode === 'PICKUP_ONLY'
                        ? 'Pickup only'
                        : form.checkoutMode === 'DELIVERY_ONLY'
                          ? 'Delivery only'
                          : 'Pickup & delivery',
                  },
                  {
                    label: 'Minimum order',
                    value: formatINR(toPaise(form.minimumOrder)),
                  },
                  {
                    label: 'Earliest pickup',
                    value: `${form.preparationLeadDays} day${Number(form.preparationLeadDays) === 1 ? '' : 's'} ahead`,
                  },
                  {
                    label: 'Booking window',
                    value: `${form.maxAdvanceDays} days`,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-sm border border-line/70 bg-sand/20 px-4 py-3"
                  >
                    <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">
                      {item.label}
                    </dt>
                    <dd className="mt-1.5 text-[0.88rem] text-ink">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </SectionCard>
          </>
        ) : null}

        {tab === 'payments' ? (
          <>
            <SectionCard
              title="Advance payment"
              description="Home bakeries usually take a booking advance. Customers pay the balance at pickup or delivery."
            >
              <div className="grid gap-5 sm:grid-cols-3">
                <Field
                  label="Advance percentage"
                  htmlFor="settings-advance-percent"
                  hint="Share of the order total."
                >
                  <Input
                    id="settings-advance-percent"
                    type="number"
                    min="1"
                    max="100"
                    value={form.advancePercent}
                    onChange={(event) => update({ advancePercent: event.target.value })}
                  />
                </Field>
                <Field
                  label="Minimum advance"
                  htmlFor="settings-min-advance"
                  hint="Never charge less than this."
                >
                  <Input
                    id="settings-min-advance"
                    type="number"
                    min="0"
                    step="50"
                    value={form.minAdvance}
                    onChange={(event) => update({ minAdvance: event.target.value })}
                  />
                </Field>
                <div className="rounded-sm border border-line/70 bg-sand/20 px-4 py-3">
                  <p className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">
                    Today&rsquo;s rule
                  </p>
                  <p className="mt-1.5 text-[0.86rem] leading-relaxed text-ink">
                    {form.advancePercent}% advance, at least {formatINR(toPaise(form.minAdvance))}
                    {form.allowFullPayment ? ', or pay in full.' : '.'}
                  </p>
                </div>
              </div>

              <div className="mt-6 border-t border-line/60 pt-2">
                <SettingRow
                  title="Allow full payment"
                  description="Customers can settle the whole order up front instead of an advance."
                >
                  <Toggle
                    checked={form.allowFullPayment}
                    onChange={(value) => update({ allowFullPayment: value })}
                    label="Allow full payment"
                  />
                </SettingRow>
                <SettingRow
                  title="Require payment proof"
                  description="Ask for a UPI reference and screenshot before the order is reviewed."
                >
                  <Toggle
                    checked={form.paymentProofRequired}
                    onChange={(value) => update({ paymentProofRequired: value })}
                    label="Require payment proof"
                  />
                </SettingRow>
              </div>
            </SectionCard>

            <SectionCard
              title="UPI collection"
              description="Where customers send the advance. The UPI name is shown on the payment step."
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  label="UPI ID"
                  htmlFor="settings-upi"
                  hint="For example thecakeatelier@upi."
                >
                  <Input
                    id="settings-upi"
                    value={form.upiId}
                    onChange={(event) => update({ upiId: event.target.value })}
                    placeholder="bakery@upi"
                  />
                </Field>
                <Field label="UPI display name" htmlFor="settings-upi-name">
                  <Input
                    id="settings-upi-name"
                    value={form.upiName}
                    onChange={(event) => update({ upiName: event.target.value })}
                    maxLength={80}
                  />
                </Field>
              </div>
            </SectionCard>

            <SectionCard
              title="Before you save"
              description="Changes apply to new quotes and orders immediately. Orders already placed keep their agreed amounts."
            >
              <ul className="space-y-2 text-[0.8rem] leading-relaxed text-muted">
                <li className="flex gap-2.5">
                  <Settings2 className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden="true" />
                  Checkout re-prices every cart on the server using these rules.
                </li>
                <li className="flex gap-2.5">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden="true" />
                  Pickup instructions appear on the confirmation, receipt and kitchen ticket.
                </li>
                <li className="flex gap-2.5">
                  <Clock3 className="mt-0.5 size-3.5 shrink-0 text-brand" aria-hidden="true" />
                  Lead time and holidays are checked again when the order is placed.
                </li>
              </ul>
            </SectionCard>
          </>
        ) : null}

        {tab === 'customCake' ? (
          <>
            <SectionCard
              title="The occasion cards"
              description="Customers pick one of these on the first step of the custom cake brief. Add anything worth celebrating — a naming, a housewarming, a festival."
            >
              <div className="space-y-2.5">
                {(form.customCake.occasions ?? []).map((entry, index) => (
                  <div
                    key={`occasion-${index}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <Input
                      value={entry.value}
                      aria-label={`Occasion ${index + 1} name`}
                      placeholder="Birthday"
                      maxLength={60}
                      onChange={(event) =>
                        updateCustomCake({
                          occasions: form.customCake.occasions.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, value: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-48"
                    />
                    <Input
                      value={entry.hint ?? ''}
                      aria-label={`Occasion ${index + 1} hint`}
                      placeholder="A short hint, such as “Milestones and candles.”"
                      maxLength={140}
                      onChange={(event) =>
                        updateCustomCake({
                          occasions: form.customCake.occasions.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, hint: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      aria-label={`Remove ${entry.value || 'occasion'}`}
                      onClick={() =>
                        updateCustomCake({
                          occasions: form.customCake.occasions.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                className="mt-3"
                onClick={() =>
                  updateCustomCake({
                    occasions: [...(form.customCake.occasions ?? []), { value: '', hint: '' }],
                  })
                }
              >
                Add occasion
              </Button>
            </SectionCard>

            <SectionCard
              title="Guest options"
              description="The quick guest-count buttons on the first step. Keep them realistic for your kitchen."
            >
              <div className="space-y-2.5">
                {(form.customCake.servings ?? []).map((entry, index) => (
                  <div
                    key={`serving-${index}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <Input
                      type="number"
                      min="1"
                      max="500"
                      value={entry.value}
                      aria-label={`Guests option ${index + 1} count`}
                      onChange={(event) =>
                        updateCustomCake({
                          servings: form.customCake.servings.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, value: event.target.value, label: '' }
                              : item,
                          ),
                        })
                      }
                      className="sm:w-24"
                    />
                    <Input
                      value={entry.label ?? ''}
                      aria-label={`Guests option ${index + 1} label`}
                      placeholder="Label, e.g. 50"
                      maxLength={20}
                      onChange={(event) =>
                        updateCustomCake({
                          servings: form.customCake.servings.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, label: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-32"
                    />
                    <Input
                      value={entry.hint ?? ''}
                      aria-label={`Guests option ${index + 1} hint`}
                      placeholder="Hint, e.g. Two tiers"
                      maxLength={60}
                      onChange={(event) =>
                        updateCustomCake({
                          servings: form.customCake.servings.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, hint: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      aria-label={`Remove guests option ${entry.value}`}
                      onClick={() =>
                        updateCustomCake({
                          servings: form.customCake.servings.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                className="mt-3"
                onClick={() =>
                  updateCustomCake({
                    servings: [...(form.customCake.servings ?? []), { value: 0, label: '', hint: '' }],
                  })
                }
              >
                Add guest option
              </Button>
            </SectionCard>

            <SectionCard
              title="Shape directions"
              description="The silhouettes customers can choose for the brief. Add a new shape when the kitchen can take it on."
            >
              <div className="space-y-2.5">
                {(form.customCake.shapes ?? []).map((entry, index) => (
                  <div key={`shape-${index}`} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      value={entry.value}
                      aria-label={`Shape ${index + 1} name`}
                      placeholder="Round"
                      maxLength={60}
                      onChange={(event) =>
                        updateCustomCake({
                          shapes: form.customCake.shapes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, value: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-48"
                    />
                    <Input
                      value={entry.meta ?? ''}
                      aria-label={`Shape ${index + 1} description`}
                      placeholder="A short description"
                      maxLength={140}
                      onChange={(event) =>
                        updateCustomCake({
                          shapes: form.customCake.shapes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, meta: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      aria-label={`Remove ${entry.value || 'shape'}`}
                      onClick={() =>
                        updateCustomCake({
                          shapes: form.customCake.shapes.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                className="mt-3"
                onClick={() =>
                  updateCustomCake({
                    shapes: [...(form.customCake.shapes ?? []), { value: '', meta: '' }],
                  })
                }
              >
                Add shape
              </Button>
            </SectionCard>

            <SectionCard
              title="Flavour directions"
              description="The flavour cards customers choose before decoration. Add a house special whenever it returns."
            >
              <div className="space-y-2.5">
                {(form.customCake.flavours ?? []).map((entry, index) => (
                  <div
                    key={`flavour-${index}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <Input
                      value={entry.value}
                      aria-label={`Flavour ${index + 1} name`}
                      placeholder="Pistachio & rose"
                      maxLength={80}
                      onChange={(event) =>
                        updateCustomCake({
                          flavours: form.customCake.flavours.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, value: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-48"
                    />
                    <Input
                      value={entry.meta ?? ''}
                      aria-label={`Flavour ${index + 1} description`}
                      placeholder="A short tasting note"
                      maxLength={200}
                      onChange={(event) =>
                        updateCustomCake({
                          flavours: form.customCake.flavours.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, meta: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      aria-label={`Remove ${entry.value || 'flavour'}`}
                      onClick={() =>
                        updateCustomCake({
                          flavours: form.customCake.flavours.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                className="mt-3"
                onClick={() =>
                  updateCustomCake({
                    flavours: [...(form.customCake.flavours ?? []), { value: '', meta: '' }],
                  })
                }
              >
                Add flavour
              </Button>
            </SectionCard>

            <SectionCard
              title="Cake sizes"
              description="The sizes customers choose from. The guest count selects the closest size automatically, and customers can still override it."
            >
              <div className="space-y-2.5">
                {(form.customCake.sizes ?? []).map((entry, index) => (
                  <div
                    key={`size-${index}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <Input
                      value={entry.value}
                      aria-label={`Size ${index + 1} name`}
                      placeholder="1 kg"
                      maxLength={60}
                      onChange={(event) =>
                        updateCustomCake({
                          sizes: form.customCake.sizes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, value: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-32"
                    />
                    <Input
                      value={entry.meta ?? ''}
                      aria-label={`Size ${index + 1} servings`}
                      placeholder="Serves 8–10"
                      maxLength={140}
                      onChange={(event) =>
                        updateCustomCake({
                          sizes: form.customCake.sizes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, meta: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-44"
                    />
                    <Input
                      value={entry.note ?? ''}
                      aria-label={`Size ${index + 1} note`}
                      placeholder="A short note"
                      maxLength={140}
                      onChange={(event) =>
                        updateCustomCake({
                          sizes: form.customCake.sizes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, note: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      aria-label={`Remove ${entry.value || 'size'}`}
                      onClick={() =>
                        updateCustomCake({
                          sizes: form.customCake.sizes.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                className="mt-3"
                onClick={() =>
                  updateCustomCake({
                    sizes: [...(form.customCake.sizes ?? []), { value: '', meta: '', note: '' }],
                  })
                }
              >
                Add size
              </Button>
              <p className="mt-2 text-[0.72rem] text-muted">
                Write the serving range in the middle field, such as “Serves 8–10”. The smart
                suggestion uses those numbers.
              </p>
            </SectionCard>

            <SectionCard
              title="Starting moods"
              description="The mood cards customers choose before the palette. Add a mood and an optional image link."
            >
              <div className="space-y-2.5">
                {(form.customCake.themes ?? []).map((entry, index) => (
                  <div
                    key={`theme-${index}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <Input
                      value={entry.value}
                      aria-label={`Mood ${index + 1} name`}
                      placeholder="Garden romance"
                      maxLength={80}
                      onChange={(event) =>
                        updateCustomCake({
                          themes: form.customCake.themes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, value: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-44"
                    />
                    <Input
                      value={entry.meta ?? ''}
                      aria-label={`Mood ${index + 1} description`}
                      placeholder="A short mood description"
                      maxLength={200}
                      onChange={(event) =>
                        updateCustomCake({
                          themes: form.customCake.themes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, meta: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-56"
                    />
                    <Input
                      value={entry.image ?? ''}
                      aria-label={`Mood ${index + 1} image URL`}
                      placeholder="Image URL (optional)"
                      maxLength={500}
                      onChange={(event) =>
                        updateCustomCake({
                          themes: form.customCake.themes.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, image: event.target.value } : item,
                          ),
                        })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      aria-label={`Remove ${entry.value || 'mood'}`}
                      onClick={() =>
                        updateCustomCake({
                          themes: form.customCake.themes.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                className="mt-3"
                onClick={() =>
                  updateCustomCake({
                    themes: [
                      ...(form.customCake.themes ?? []),
                      { value: '', meta: '', image: '' },
                    ],
                  })
                }
              >
                Add mood
              </Button>
            </SectionCard>

            <SectionCard
              title="Palette colours"
              description="The colour swatches customers choose from. Use a six-digit hex code, such as #E7C6C2."
            >
              <div className="space-y-2.5">
                {(form.customCake.colours ?? []).map((entry, index) => (
                  <div
                    key={`colour-${index}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <span
                      aria-hidden="true"
                      className="size-8 shrink-0 rounded-sm border border-line"
                      style={{
                        backgroundColor: /^#[0-9a-fA-F]{6}$/.test(String(entry.hex ?? ''))
                          ? entry.hex
                          : 'transparent',
                      }}
                    />
                    <Input
                      value={entry.name}
                      aria-label={`Colour ${index + 1} name`}
                      placeholder="Blush"
                      maxLength={40}
                      onChange={(event) =>
                        updateCustomCake({
                          colours: form.customCake.colours.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, name: event.target.value } : item,
                          ),
                        })
                      }
                      className="sm:w-40"
                    />
                    <Input
                      value={entry.hex}
                      aria-label={`Colour ${index + 1} hex code`}
                      placeholder="#E7C6C2"
                      maxLength={7}
                      onChange={(event) =>
                        updateCustomCake({
                          colours: form.customCake.colours.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, hex: event.target.value.toUpperCase() }
                              : item,
                          ),
                        })
                      }
                      className="sm:w-32"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      aria-label={`Remove ${entry.name || 'colour'}`}
                      onClick={() =>
                        updateCustomCake({
                          colours: form.customCake.colours.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        })
                      }
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={Plus}
                className="mt-3"
                onClick={() =>
                  updateCustomCake({
                    colours: [...(form.customCake.colours ?? []), { name: '', hex: '#E7C6C2' }],
                  })
                }
              >
                Add colour
              </Button>
            </SectionCard>

            <SectionCard
              title="Event date and budget rules"
              description="How much notice a custom cake needs, and the budget range the brief opens with. Pickup windows, daily pickup limits and closed days come from the Pickup screen."
            >
              <div className="grid gap-5 sm:grid-cols-3">
                <Field
                  label="Minimum notice"
                  htmlFor="custom-cake-lead"
                  hint="Days between the brief and the event."
                >
                  <Input
                    id="custom-cake-lead"
                    type="number"
                    min="0"
                    max="60"
                    value={form.customCake.leadDays}
                    onChange={(event) => updateCustomCake({ leadDays: event.target.value })}
                  />
                </Field>
                <Field label="Budget starts at" htmlFor="custom-cake-budget-min" hint="Rupees.">
                  <Input
                    id="custom-cake-budget-min"
                    type="number"
                    min="500"
                    step="100"
                    value={form.customCake.budgetMin}
                    onChange={(event) => updateCustomCake({ budgetMin: event.target.value })}
                  />
                </Field>
                <Field label="Budget up to" htmlFor="custom-cake-budget-max" hint="Rupees.">
                  <Input
                    id="custom-cake-budget-max"
                    type="number"
                    min="500"
                    step="100"
                    value={form.customCake.budgetMax}
                    onChange={(event) => updateCustomCake({ budgetMax: event.target.value })}
                  />
                </Field>
              </div>
              <div className="mt-5 border-t border-line/60 pt-4">
                <SettingRow
                  title="Custom cake requests"
                  description="Turning this off hides the brief and the request buttons on the storefront."
                >
                  <Toggle
                    checked={form.customCakeRequestsEnabled}
                    onChange={(value) => update({ customCakeRequestsEnabled: value })}
                    label="Custom cake requests"
                  />
                </SettingRow>
              </div>
              <Notice tone="neutral" className="mt-4">
                Occasions still need a matching icon on the storefront. Known names such as Birthday,
                Anniversary, Wedding, Baby shower, Corporate and Just because keep their artwork; new
                names use a plain cake mark.
              </Notice>
            </SectionCard>
          </>
        ) : null}
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-line/70 bg-canvas/95 px-4 py-3 backdrop-blur-md sm:mx-0 sm:rounded-t-md sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[0.72rem] text-muted">
            {dirty ? 'Unsaved changes in this bakery profile.' : 'Everything here is saved.'}
          </p>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={!dirty || saving}
              onClick={() => {
                setForm(baseline)
                setFormError('')
              }}
            >
              Discard
            </Button>
            <Button
              size="sm"
              icon={Save}
              loading={saving}
              disabled={!canManage || !dirty}
              onClick={save}
            >
              Save changes
            </Button>
          </div>
        </div>
      </div>
    </Container>
  )
}
