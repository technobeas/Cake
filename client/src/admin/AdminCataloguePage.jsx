import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Cake,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  GripVertical,
  ImagePlus,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { useConfirm } from '../design-system/components/feedback/ConfirmProvider'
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
import { formatINR, paiseToRupees, rupeesToPaise } from '../design-system/utilities/money'
import { prepareReferenceImage } from '../storefront/lib/imageUpload'
import { assetUrl } from '../storefront/lib/api'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const MAX_IMAGES = 3
const MAX_OPTIONS = 8
const MAX_PAIRINGS = 12

const STATUS_META = {
  DRAFT: { label: 'Draft', tone: 'warning' },
  ACTIVE: { label: 'Published', tone: 'success' },
  ARCHIVED: { label: 'Archived', tone: 'outline' },
}

const FLAG_OPTIONS = [
  { key: 'isFeatured', label: 'Featured', icon: Star },
  { key: 'isTrending', label: 'Trending', icon: TrendingUp },
  { key: 'isBestseller', label: 'Best-selling', icon: BadgeCheck },
  { key: 'isNewArrival', label: 'New arrival', icon: Sparkles },
]

const OPTION_PRESETS = [
  {
    name: 'Size',
    type: 'SINGLE',
    values: [
      { label: '0.5 kg', priceDeltaPaise: 0, isDefault: true },
      { label: '1 kg', priceDeltaPaise: 20000 },
      { label: '1.5 kg', priceDeltaPaise: 40000 },
      { label: '2 kg', priceDeltaPaise: 60000 },
    ],
  },
  {
    name: 'Egg preference',
    type: 'SINGLE',
    values: [
      { label: 'With egg', priceDeltaPaise: 0, isDefault: true },
      { label: 'Eggless', priceDeltaPaise: 8000 },
    ],
  },
  {
    name: 'Flavour',
    type: 'SINGLE',
    values: [
      { label: 'Chocolate', priceDeltaPaise: 0, isDefault: true },
      { label: 'Vanilla', priceDeltaPaise: 0 },
      { label: 'Red Velvet', priceDeltaPaise: 10000 },
    ],
  },
  {
    name: 'Filling',
    type: 'SINGLE',
    values: [
      { label: 'Chocolate Ganache', priceDeltaPaise: 0, isDefault: true },
      { label: 'Fruit Filling', priceDeltaPaise: 8000 },
    ],
  },
  {
    name: 'Special extras',
    type: 'MULTI',
    isRequired: false,
    maxSelections: 3,
    values: [
      { label: 'Ferrero', priceDeltaPaise: 15000 },
      { label: 'Oreo', priceDeltaPaise: 10000 },
      { label: 'Premium decoration', priceDeltaPaise: 15000 },
    ],
  },
  {
    name: 'Shape',
    type: 'SINGLE',
    values: [
      { label: 'Round', priceDeltaPaise: 0, isDefault: true },
      { label: 'Square', priceDeltaPaise: 0 },
      { label: 'Heart', priceDeltaPaise: 5000 },
    ],
  },
  {
    name: 'Add-ons',
    type: 'MULTI',
    isRequired: false,
    maxSelections: 4,
    values: [
      { label: 'Candles', priceDeltaPaise: 4000 },
      { label: 'Cake topper', priceDeltaPaise: 8000 },
    ],
  },
]

const TAG_SUGGESTIONS = ['birthday', 'anniversary', 'chocolate', 'eggless', 'photo cake', 'wedding']

const EMPTY_FILTERS = { q: '', status: 'ALL', categoryId: 'all', flag: 'all' }

function todayInput() {
  return new Date().toISOString().slice(0, 10)
}

function preparationNotice(hours) {
  const value = Math.max(0, Number(hours) || 0)
  return `${value} hour${value === 1 ? '' : 's'} notice`
}

function blankValue() {
  return { key: `v-${Math.random().toString(36).slice(2, 8)}`, label: '', price: '', isDefault: false, isAvailable: true }
}

function blankOption() {
  return {
    key: `o-${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    type: 'SINGLE',
    isRequired: true,
    maxSelections: '',
    values: [blankValue()],
  }
}

function emptyForm(categoryId = '') {
  return {
    name: '',
    categoryId,
    description: '',
    status: 'DRAFT',
    basePrice: '',
    servesMin: '',
    servesMax: '',
    preparationHours: '72',
    isFeatured: false,
    isTrending: false,
    isBestseller: false,
    isNewArrival: false,
    isAvailable: true,
    seasonal: false,
    availableFrom: '',
    availableUntil: '',
    tags: '',
    images: [],
    options: [],
    pairedProductIds: [],
  }
}

function productToForm(product) {
  return {
    name: product.name ?? '',
    categoryId: product.category?.id ?? '',
    description: product.description ?? '',
    status: product.status ?? 'DRAFT',
    basePrice: String(paiseToRupees(product.basePricePaise)),
    servesMin: product.servesMin != null ? String(product.servesMin) : '',
    servesMax: product.servesMax != null ? String(product.servesMax) : '',
    preparationHours: String(product.preparationHours ?? (product.preparationDays ?? 3) * 24),
    isFeatured: Boolean(product.flags?.featured),
    isTrending: Boolean(product.flags?.trending),
    isBestseller: Boolean(product.flags?.bestseller),
    isNewArrival: Boolean(product.flags?.newArrival),
    isAvailable: product.availability?.isAvailable !== false,
    seasonal: Boolean(product.availability?.seasonal),
    availableFrom: product.availability?.availableFrom ?? '',
    availableUntil: product.availability?.availableUntil ?? '',
    tags: (product.tags ?? []).join(', '),
    pairedProductIds: (product.pairings ?? []).map((pairing) => pairing.id),
    images: (product.images ?? []).map((image) => ({ url: image.url, alt: image.alt ?? '' })),
    options: (product.options ?? []).map((option) => ({
      key: option.id,
      id: option.id,
      name: option.name,
      type: option.type,
      isRequired: option.isRequired,
      maxSelections:
        option.type === 'MULTI' && option.maxSelections !== option.values?.length
          ? String(option.maxSelections)
          : String(option.maxSelections ?? ''),
      values: (option.values ?? []).map((value) => ({
        key: value.id,
        id: value.id,
        label: value.label,
        price: String(paiseToRupees(value.priceDeltaPaise)),
        isDefault: Boolean(value.isDefault),
        isAvailable: value.isAvailable !== false,
      })),
    })),
  }
}

function formEstimate(form) {
  let min = rupeesToPaise(form.basePrice)
  let max = min
  for (const option of form.options) {
    const deltas = option.values
      .filter((value) => value.label.trim() && value.isAvailable)
      .map((value) => rupeesToPaise(value.price))
    if (!deltas.length) continue
    if (option.type === 'SINGLE' && option.isRequired) {
      min += Math.min(...deltas)
      max += Math.max(...deltas)
    } else {
      max += deltas.filter((delta) => delta > 0).reduce((sum, delta) => sum + delta, 0)
    }
  }
  return { min, max }
}

function buildPayload(form) {
  return {
    name: form.name.trim(),
    categoryId: form.categoryId || null,
    description: form.description.trim() || undefined,
    status: form.status,
    basePricePaise: rupeesToPaise(form.basePrice),
    servesMin: form.servesMin === '' ? null : Number(form.servesMin),
    servesMax: form.servesMax === '' ? null : Number(form.servesMax),
    preparationHours: Number(form.preparationHours || 0),
    isFeatured: form.isFeatured,
    isTrending: form.isTrending,
    isBestseller: form.isBestseller,
    isNewArrival: form.isNewArrival,
    isAvailable: form.isAvailable,
    availableFrom: form.seasonal && form.availableFrom ? form.availableFrom : null,
    availableUntil: form.seasonal && form.availableUntil ? form.availableUntil : null,
    tags: form.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    pairedProductIds: form.pairedProductIds ?? [],
    images: form.images.map((image) => ({ url: image.url, alt: image.alt || undefined })),
    options: form.options
      .filter((option) => option.name.trim())
      .map((option) => ({
        ...(option.id ? { id: option.id } : {}),
        name: option.name.trim(),
        type: option.type,
        isRequired: option.type === 'MULTI' ? Boolean(option.isRequired) : true,
        maxSelections:
          option.type === 'MULTI'
            ? Math.max(1, Number(option.maxSelections) || option.values.length)
            : 1,
        values: option.values
          .filter((value) => value.label.trim())
          .map((value) => ({
            ...(value.id ? { id: value.id } : {}),
            label: value.label.trim(),
            priceDeltaPaise: rupeesToPaise(value.price),
            isDefault: option.type === 'SINGLE' ? Boolean(value.isDefault) : false,
            isAvailable: value.isAvailable !== false,
          })),
      })),
  }
}

function validateForm(form) {
  if (form.name.trim().length < 2) return 'Give the cake a name of at least two characters.'
  if (form.basePrice === '' || Number(form.basePrice) < 0) return 'Enter a valid base price.'
  if (form.seasonal && form.availableFrom && form.availableUntil && form.availableFrom > form.availableUntil) {
    return 'The seasonal start date must be before the end date.'
  }
  if (form.servesMin && form.servesMax && Number(form.servesMax) < Number(form.servesMin)) {
    return 'Serves up to cannot be less than serves from.'
  }
  for (const option of form.options) {
    if (!option.name.trim()) continue
    const filled = option.values.filter((value) => value.label.trim())
    if (!filled.length) return `Add at least one choice to the “${option.name}” variation.`
    if (option.type === 'SINGLE' && filled.filter((value) => value.isDefault).length > 1) {
      return `Only one “${option.name}” choice can be the default.`
    }
  }
  return ''
}

function ProductDialog({
  open,
  product,
  categories,
  defaultCategoryId,
  canManage,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(() => (product ? productToForm(product) : emptyForm(defaultCategoryId)))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [pairingOptions, setPairingOptions] = useState([])
  const [pairingLoading, setPairingLoading] = useState(false)
  const fileRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setForm(product ? productToForm(product) : emptyForm(defaultCategoryId))
    setError('')
  }, [open, product, defaultCategoryId])

  useEffect(() => {
    if (!open) return undefined
    let active = true
    setPairingLoading(true)
    adminApi
      .listCatalogueProductOptions()
      .then((result) => {
        if (active) setPairingOptions(result.products ?? [])
      })
      .catch(() => {
        if (active) setPairingOptions([])
      })
      .finally(() => {
        if (active) setPairingLoading(false)
      })
    return () => {
      active = false
    }
  }, [open])

  const patch = (updates) => setForm((current) => ({ ...current, ...updates }))
  const estimate = useMemo(() => formEstimate(form), [form])
  const pairingCandidates = useMemo(
    () => pairingOptions.filter((option) => option.id !== product?.id),
    [pairingOptions, product?.id],
  )

  const togglePairing = (id) =>
    setForm((current) => {
      const selected = current.pairedProductIds ?? []
      if (selected.includes(id)) {
        return { ...current, pairedProductIds: selected.filter((entry) => entry !== id) }
      }
      if (selected.length >= MAX_PAIRINGS) return current
      return { ...current, pairedProductIds: [...selected, id] }
    })

  const updateOption = (index, updates) =>
    setForm((current) => ({
      ...current,
      options: current.options.map((option, position) =>
        position === index ? { ...option, ...updates } : option,
      ),
    }))

  const updateValue = (optionIndex, valueIndex, updates) =>
    setForm((current) => ({
      ...current,
      options: current.options.map((option, position) => {
        if (position !== optionIndex) return option
        return {
          ...option,
          values: option.values.map((value, index) => {
            if (index !== valueIndex) {
              return updates.isDefault ? { ...value, isDefault: false } : value
            }
            return { ...value, ...updates }
          }),
        }
      }),
    }))

  const addPreset = (preset) =>
    setForm((current) => ({
      ...current,
      options: [
        ...current.options,
        {
          key: `o-${Math.random().toString(36).slice(2, 8)}`,
          name: preset.name,
          type: preset.type,
          isRequired: preset.isRequired !== false,
          maxSelections: preset.maxSelections ? String(preset.maxSelections) : '',
          values: preset.values.map((value) => ({
            key: `v-${Math.random().toString(36).slice(2, 8)}`,
            label: value.label,
            price: String(paiseToRupees(value.priceDeltaPaise)),
            isDefault: Boolean(value.isDefault),
            isAvailable: true,
          })),
        },
      ],
    }))

  const uploadImage = async (file) => {
    if (!file || form.images.length >= MAX_IMAGES) return
    setUploading(true)
    setError('')
    try {
      const prepared = await prepareReferenceImage(file)
      const url = await adminApi.uploadProductImage(prepared.dataUrl)
      setForm((current) => ({
        ...current,
        images: [...current.images, { url, alt: current.name }].slice(0, MAX_IMAGES),
      }))
    } catch (uploadError) {
      setError(uploadError?.message || 'That image could not be uploaded.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const submit = async () => {
    const problem = validateForm(form)
    if (problem) {
      setError(problem)
      return
    }
    setSaving(true)
    setError('')
    try {
      const payload = buildPayload(form)
      const saved = product
        ? await adminApi.updateCatalogueProduct(product.id, payload)
        : await adminApi.createCatalogueProduct(payload)
      onSaved(saved)
    } catch (saveError) {
      setError(saveError?.message || 'That cake could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={product ? 'Edit cake' : 'Add a cake'}
      description="Prices are stored in paise. Every selected variation is re-validated on the server at checkout."
      footer={
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[0.78rem] text-muted">
            Live range <span className="font-medium text-ink">{formatINR(estimate.min)}</span>
            {estimate.max > estimate.min ? ` – ${formatINR(estimate.max)}` : ''}
          </p>
          <div className="flex gap-2 sm:justify-end">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button variant="brand" onClick={submit} loading={saving} disabled={!canManage}>
              {product ? 'Save cake' : 'Create cake'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-8 px-6 py-6">
        {error ? <Notice tone="danger" title="Check this">{error}</Notice> : null}

        <section className="grid gap-5 sm:grid-cols-2">
          <Field label="Cake name" required className="sm:col-span-2">
            <Input
              value={form.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Belgian Chocolate Truffle"
              maxLength={100}
            />
          </Field>

          <Field label="Category" optional>
            <Select
              value={form.categoryId}
              onChange={(event) => patch({ categoryId: event.target.value })}
            >
              <option value="">Uncategorised</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Base price (₹)" required hint="Before variation add-ons.">
            <Input
              type="number"
              min="0"
              step="1"
              value={form.basePrice}
              onChange={(event) => patch({ basePrice: event.target.value })}
              placeholder="700"
            />
          </Field>

          <Field label="Description" optional className="sm:col-span-2">
            <Textarea
              rows={4}
              value={form.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder="Layers of dark chocolate ganache, finished with a mirror glaze."
              maxLength={2000}
            />
          </Field>

          <Field label="Serves from" optional>
            <Input
              type="number"
              min="1"
              value={form.servesMin}
              onChange={(event) => patch({ servesMin: event.target.value })}
              placeholder="6"
            />
          </Field>

          <Field label="Serves up to" optional>
            <Input
              type="number"
              min="1"
              value={form.servesMax}
              onChange={(event) => patch({ servesMax: event.target.value })}
              placeholder="8"
            />
          </Field>

          <Field
            label="Preparation time (hours)"
            hint="Minimum notice before pickup or delivery. For example, 48 for two days, 72 for three or 96 for four days."
          >
            <Input
              type="number"
              min="0"
              max="2160"
              step="1"
              value={form.preparationHours}
              onChange={(event) => patch({ preparationHours: event.target.value })}
            />
          </Field>

          <Field label="Publish state">
            <Select
              value={form.status}
              onChange={(event) => patch({ status: event.target.value })}
            >
              <option value="DRAFT">Draft — hidden from the storefront</option>
              <option value="ACTIVE">Published — on sale</option>
              <option value="ARCHIVED">Archived — retired</option>
            </Select>
          </Field>

          <Field label="Tags" optional hint="Comma separated, up to 12. Used by search." className="sm:col-span-2">
            <Input
              value={form.tags}
              onChange={(event) => patch({ tags: event.target.value })}
              placeholder="birthday, chocolate, eggless"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TAG_SUGGESTIONS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    const tags = form.tags
                      .split(',')
                      .map((value) => value.trim())
                      .filter(Boolean)
                    if (tags.includes(tag)) return
                    patch({ tags: [...tags, tag].join(', ') })
                  }}
                  className="rounded-full border border-line bg-paper px-2.5 py-1 text-[0.68rem] text-muted transition-colors hover:border-ink/40 hover:text-ink"
                >
                  + {tag}
                </button>
              ))}
            </div>
          </Field>
        </section>

        <section className="space-y-4 border-t border-line/60 pt-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl text-ink">Photography</h3>
              <p className="mt-1 text-[0.78rem] text-muted">Up to three images, the first is the cover.</p>
            </div>
            <Badge tone={form.images.length === MAX_IMAGES ? 'success' : 'outline'}>
              {form.images.length}/{MAX_IMAGES}
            </Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {form.images.map((image, index) => (
              <div key={`${image.url}-${index}`} className="group relative overflow-hidden rounded-md border border-line/70 bg-sand/30">
                <img src={assetUrl(image.url)} alt={image.alt || form.name || 'Cake'} className="aspect-[4/3] w-full object-cover" />
                {index === 0 ? (
                  <span className="absolute left-2 top-2">
                    <Badge tone="ink">Cover</Badge>
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() =>
                    setForm((current) => ({
                      ...current,
                      images: current.images.filter((_, position) => position !== index),
                    }))
                  }
                  className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-paper/90 text-ink shadow-soft transition-colors hover:bg-danger hover:text-white"
                  aria-label={`Remove image ${index + 1}`}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}

            {form.images.length < MAX_IMAGES ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading || !canManage}
                className={cn(
                  'flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line text-muted transition-colors',
                  'hover:border-ink/40 hover:text-ink disabled:cursor-not-allowed disabled:opacity-55',
                )}
              >
                {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                <span className="text-[0.7rem] uppercase tracking-[0.14em]">
                  {uploading ? 'Uploading' : 'Add image'}
                </span>
              </button>
            ) : null}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => uploadImage(event.target.files?.[0])}
          />
        </section>

        <section className="space-y-4 border-t border-line/60 pt-6">
          <h3 className="font-display text-xl text-ink">Merchandising</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {FLAG_OPTIONS.map((flag) => (
              <div
                key={flag.key}
                className="flex items-center justify-between gap-3 rounded-md border border-line/70 bg-paper px-4 py-3"
              >
                <span className="flex items-center gap-2 text-[0.8rem] text-ink">
                  <flag.icon className="size-4 text-brand" strokeWidth={1.6} />
                  {flag.label}
                </span>
                <Toggle
                  checked={form[flag.key]}
                  onChange={(next) => patch({ [flag.key]: next })}
                  label={flag.label}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-line/70 bg-paper px-4 py-3">
            <div>
              <p className="text-[0.8rem] text-ink">Available to order</p>
              <p className="mt-0.5 text-[0.72rem] text-muted">
                Switch off to show the cake as sold out without unpublishing it.
              </p>
            </div>
            <Toggle
              checked={form.isAvailable}
              onChange={(next) => patch({ isAvailable: next })}
              label="Available to order"
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-line/70 bg-paper px-4 py-3">
            <div>
              <p className="text-[0.8rem] text-ink">Seasonal availability</p>
              <p className="mt-0.5 text-[0.72rem] text-muted">
                Hide the cake outside a date window, both dates inclusive.
              </p>
            </div>
            <Toggle
              checked={form.seasonal}
              onChange={(next) =>
                patch({
                  seasonal: next,
                  ...(next ? {} : { availableFrom: '', availableUntil: '' }),
                })
              }
              label="Seasonal availability"
            />
          </div>

          {form.seasonal ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Available from">
                <Input
                  type="date"
                  value={form.availableFrom}
                  min={todayInput()}
                  onChange={(event) => patch({ availableFrom: event.target.value })}
                />
              </Field>
              <Field label="Available until">
                <Input
                  type="date"
                  value={form.availableUntil}
                  onChange={(event) => patch({ availableUntil: event.target.value })}
                />
              </Field>
            </div>
          ) : null}
        </section>

        <section className="space-y-4 border-t border-line/60 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-xl text-ink">Little extras</h3>
              <p className="mt-1 max-w-2xl text-[0.78rem] text-muted">
                Choose what customers see in the bag when this cake is added. For example,
                pick Strawberry Buttercream Cupcakes for Strawberry Dream. Only published,
                available cakes appear in the bag.
              </p>
            </div>
            <Badge tone={form.pairedProductIds.length ? 'success' : 'outline'}>
              {form.pairedProductIds.length}/{MAX_PAIRINGS} selected
            </Badge>
          </div>

          {pairingLoading ? (
            <div className="flex items-center gap-2 rounded-md border border-line/70 bg-paper px-4 py-4 text-[0.75rem] text-muted">
              <Loader2 className="size-4 animate-spin text-brand" /> Loading cakes
            </div>
          ) : pairingCandidates.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-4 py-4 text-[0.78rem] text-muted">
              Add another cake first, then choose it as a little extra here.
            </p>
          ) : (
            <div className="grid max-h-64 gap-2 overflow-y-auto rounded-md border border-line/70 bg-sand/15 p-3 sm:grid-cols-2">
              {pairingCandidates.map((option) => {
                const checked = form.pairedProductIds.includes(option.id)
                const atMax = !checked && form.pairedProductIds.length >= MAX_PAIRINGS
                const statusLabel =
                  option.status === 'ACTIVE'
                    ? 'Published'
                    : option.status === 'DRAFT'
                      ? 'Draft'
                      : 'Archived'
                return (
                  <label
                    key={option.id}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-[0.78rem] transition-colors',
                      checked
                        ? 'border-brand bg-brand/5'
                        : 'border-line/70 bg-paper hover:border-ink/30',
                      atMax && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={atMax}
                        onChange={() => togglePairing(option.id)}
                        className="size-4 shrink-0 accent-[#7a5b3a]"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">
                          {option.name}
                        </span>
                        <span className="block truncate text-[0.66rem] text-muted">
                          {option.category?.name ?? 'Uncategorised'} · {statusLabel}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-[0.7rem] tabular-nums text-muted">
                      {formatINR(option.basePricePaise)}
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </section>

        <section className="space-y-4 border-t border-line/60 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-xl text-ink">Variations</h3>
              <p className="mt-1 text-[0.78rem] text-muted">
                Each choice can add its own price. Checkout recalculates the total from these values.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              icon={Plus}
              onClick={() =>
                setForm((current) =>
                  current.options.length >= MAX_OPTIONS
                    ? current
                    : { ...current, options: [...current.options, blankOption()] },
                )
              }
              disabled={form.options.length >= MAX_OPTIONS}
            >
              Add variation
            </Button>
          </div>

          <div className="rounded-md border border-dashed border-line px-4 py-4">
            <p className="text-[0.8rem] text-muted">
              {form.options.length === 0
                ? 'No variations yet. Start from a preset or add your own.'
                : 'Add another variation from a preset, or use “Add variation” for a custom one.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {OPTION_PRESETS.map((preset) => {
                const added = form.options.some(
                  (option) => option.name.trim().toLowerCase() === preset.name.toLowerCase(),
                )
                const unavailable = added || form.options.length >= MAX_OPTIONS
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => addPreset(preset)}
                    disabled={unavailable}
                    aria-pressed={added}
                    className="rounded-full border border-line bg-paper px-3 py-1.5 text-[0.7rem] text-ink transition-colors hover:border-ink/40 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {added ? `✓ ${preset.name}` : `+ ${preset.name}`}
                  </button>
                )
              })}
            </div>
          </div>

          {form.options.length > 0 ? (
            <div className="space-y-4">
              {form.options.map((option, optionIndex) => (
                <div key={option.key} className="rounded-md border border-line/70 bg-sand/20 p-4">
                  <div className="grid gap-3 sm:grid-cols-[1fr_150px_auto] sm:items-end">
                    <Field label="Variation name">
                      <Input
                        value={option.name}
                        onChange={(event) => updateOption(optionIndex, { name: event.target.value })}
                        placeholder="Size"
                        maxLength={40}
                      />
                    </Field>
                    <Field label="Selection">
                      <Select
                        value={option.type}
                        onChange={(event) => updateOption(optionIndex, { type: event.target.value })}
                      >
                        <option value="SINGLE">Pick one</option>
                        <option value="MULTI">Pick many</option>
                      </Select>
                    </Field>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          options: current.options.filter((_, position) => position !== optionIndex),
                        }))
                      }
                      className="mb-1 flex size-10 items-center justify-center rounded-md border border-line text-muted transition-colors hover:border-danger/40 hover:text-danger"
                      aria-label={`Remove ${option.name || 'variation'}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-4">
                    {option.type === 'MULTI' ? (
                      <>
                        <label className="flex items-center gap-2 text-[0.75rem] text-muted">
                          <Toggle
                            checked={option.isRequired}
                            onChange={(next) => updateOption(optionIndex, { isRequired: next })}
                            label="Required"
                          />
                          Required
                        </label>
                        <label className="flex items-center gap-2 text-[0.75rem] text-muted">
                          Up to
                          <Input
                            type="number"
                            min="1"
                            className="h-9 w-20 px-2"
                            value={option.maxSelections}
                            onChange={(event) =>
                              updateOption(optionIndex, { maxSelections: event.target.value })
                            }
                            placeholder={String(option.values.length || 1)}
                          />
                          choices
                        </label>
                      </>
                    ) : (
                      <p className="text-[0.72rem] text-muted">
                        One choice per cake. Mark a default for pre-selected cakes.
                      </p>
                    )}
                  </div>

                  <div className="mt-4 space-y-2">
                    <div className="grid grid-cols-[1fr_110px_auto_auto] items-center gap-2 text-[0.64rem] uppercase tracking-[0.14em] text-muted">
                      <span>Choice</span>
                      <span>Extra ₹</span>
                      <span className="text-center">Default</span>
                      <span className="sr-only">Remove</span>
                    </div>
                    {option.values.map((value, valueIndex) => (
                      <div
                        key={value.key}
                        className="grid grid-cols-[1fr_110px_auto_auto] items-center gap-2"
                      >
                        <Input
                          className="h-10"
                          value={value.label}
                          onChange={(event) =>
                            updateValue(optionIndex, valueIndex, { label: event.target.value })
                          }
                          placeholder="1 kg"
                          maxLength={40}
                        />
                        <Input
                          className="h-10"
                          type="number"
                          step="1"
                          value={value.price}
                          onChange={(event) =>
                            updateValue(optionIndex, valueIndex, { price: event.target.value })
                          }
                          placeholder="0"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateValue(optionIndex, valueIndex, { isDefault: !value.isDefault })
                          }
                          aria-label={`Make ${value.label || 'choice'} the default`}
                          className={cn(
                            'flex size-10 items-center justify-center rounded-md border transition-colors',
                            value.isDefault
                              ? 'border-brand bg-brand/10 text-brand'
                              : 'border-line text-muted hover:border-ink/40 hover:text-ink',
                            option.type === 'MULTI' && 'opacity-35',
                          )}
                          disabled={option.type === 'MULTI'}
                        >
                          <Star className={cn('size-4', value.isDefault && 'fill-current')} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              options: current.options.map((entry, position) =>
                                position === optionIndex
                                  ? {
                                      ...entry,
                                      values: entry.values.filter((_, index) => index !== valueIndex),
                                    }
                                  : entry,
                              ),
                            }))
                          }
                          className="flex size-10 items-center justify-center rounded-md text-muted transition-colors hover:text-danger"
                          aria-label={`Remove ${value.label || 'choice'}`}
                        >
                          <X className="size-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          options: current.options.map((entry, position) =>
                            position === optionIndex
                              ? { ...entry, values: [...entry.values, blankValue()] }
                              : entry,
                          ),
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-[0.72rem] font-medium text-brand transition-colors hover:text-ink"
                    >
                      <Plus className="size-3.5" /> Add choice
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </Dialog>
  )
}

function CategoriesDialog({ open, categories, canManage, canDelete, onClose, onChanged }) {
  const confirm = useConfirm()
  const [newCategory, setNewCategory] = useState({ name: '', description: '' })
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState({ name: '', description: '', isActive: true })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setNewCategory({ name: '', description: '' })
    setEditingId(null)
    setDraft({ name: '', description: '', isActive: true })
    setError('')
  }, [open])

  const run = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action()
      await onChanged()
    } catch (actionError) {
      setError(actionError?.message || 'That category change could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const add = () =>
    run(async () => {
      if (newCategory.name.trim().length < 2) {
        throw new Error('Give the category a name of at least two characters.')
      }
      await adminApi.createProductCategory({
        name: newCategory.name.trim(),
        description: newCategory.description.trim() || undefined,
        isActive: true,
      })
      setNewCategory({ name: '', description: '' })
    })

  const save = (category) =>
    run(async () => {
      if (draft.name.trim().length < 2) {
        throw new Error('Give the category a name of at least two characters.')
      }
      await adminApi.updateProductCategory(category.id, {
        name: draft.name.trim(),
        description: draft.description.trim(),
        isActive: draft.isActive,
      })
      setEditingId(null)
    })

  // Category order is the storefront menu order. Re-number every category so
  // repeated taps cannot leave two sections sharing a position.
  const move = (category, direction) => {
    const index = categories.findIndex((entry) => entry.id === category.id)
    const target = categories[index + direction]
    if (index < 0 || !target) return
    const order = categories.map((entry) => entry.id)
    const moved = order[index]
    order[index] = order[index + direction]
    order[index + direction] = moved
    run(async () => {
      await Promise.all(
        order.map((id, position) =>
          adminApi.updateProductCategory(id, { position }),
        ),
      )
    })
  }

  const remove = async (category) => {
    const approved = await confirm({
      title: `Delete “${category.name}”?`,
      description: `${category.productCount} cake${category.productCount === 1 ? '' : 's'} will become uncategorised. Cakes themselves are not deleted.`,
      confirmLabel: 'Delete category',
    })
    if (!approved) return
    run(() => adminApi.deleteProductCategory(category.id))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="md"
      title="Category management"
      description="Categories are the storefront menu sections. Rename, describe and reorder them; deleting a category keeps its cakes, uncategorised."
    >
      <div className="space-y-6 px-6 py-6">
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <div className="space-y-3 rounded-md border border-line/70 bg-sand/20 p-4">
          <Field label="New category">
            <Input
              value={newCategory.name}
              onChange={(event) => setNewCategory((current) => ({ ...current, name: event.target.value }))}
              placeholder="Photo Cakes"
              maxLength={60}
            />
          </Field>
          <Field label="Description" optional>
            <Input
              value={newCategory.description}
              onChange={(event) =>
                setNewCategory((current) => ({ ...current, description: event.target.value }))
              }
              placeholder="Edible-print cakes for milestones."
              maxLength={400}
            />
          </Field>
          <Button
            size="sm"
            variant="brand"
            icon={FolderPlus}
            onClick={add}
            loading={busy}
            disabled={!canManage}
          >
            Add category
          </Button>
        </div>

        <div className="space-y-2">
          {categories.length === 0 ? (
            <EmptyState compact icon={Layers} title="No categories yet" />
          ) : (
            categories.map((category) => (
              <div
                key={category.id}
                className="flex flex-wrap items-center gap-3 rounded-md border border-line/70 bg-paper px-4 py-3"
              >
                {editingId === category.id ? (
                  <>
                    <div className="flex min-w-[12rem] flex-1 flex-col gap-1.5">
                      <Input
                        className="h-9"
                        value={draft.name}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, name: event.target.value }))
                        }
                        aria-label={`Name for ${category.name}`}
                      />
                      <Input
                        className="h-9"
                        value={draft.description}
                        placeholder="Short description for the storefront"
                        maxLength={400}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, description: event.target.value }))
                        }
                        aria-label={`Description for ${category.name}`}
                      />
                    </div>
                    <label className="flex items-center gap-2 text-[0.72rem] text-muted">
                      <Toggle
                        checked={draft.isActive}
                        onChange={(next) => setDraft((current) => ({ ...current, isActive: next }))}
                        label="Active"
                      />
                      Active
                    </label>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="brand" onClick={() => save(category)} loading={busy}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <GripVertical className="size-3.5 shrink-0 text-muted/40" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.85rem] text-ink">{category.name}</p>
                      {category.description ? (
                        <p className="mt-0.5 line-clamp-1 text-[0.7rem] text-muted">
                          {category.description}
                        </p>
                      ) : null}
                      <p className="text-[0.7rem] text-muted">
                        {category.productCount} cake{category.productCount === 1 ? '' : 's'}
                        {category.isActive ? '' : ' · hidden from the storefront'}
                      </p>
                    </div>
                    {category.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="outline">Hidden</Badge>}
                    <div className="flex gap-0.5">
                      <button
                        type="button"
                        onClick={() => move(category, -1)}
                        disabled={!canManage || busy || category.id === categories[0]?.id}
                        className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-sand hover:text-ink disabled:opacity-30"
                        aria-label={`Move ${category.name} earlier`}
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(category, 1)}
                        disabled={
                          !canManage || busy || category.id === categories[categories.length - 1]?.id
                        }
                        className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-sand hover:text-ink disabled:opacity-30"
                        aria-label={`Move ${category.name} later`}
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(category.id)
                        setDraft({
                          name: category.name,
                          description: category.description ?? '',
                          isActive: category.isActive,
                        })
                      }}
                      className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-sand hover:text-ink disabled:opacity-30"
                      disabled={!canManage}
                      aria-label={`Edit ${category.name}`}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(category)}
                      className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                      aria-label={`Delete ${category.name}`}
                      disabled={!canDelete}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Dialog>
  )
}

export function AdminCataloguePage() {
  const { can, entitlements } = useAdminAuth()
  const confirm = useConfirm()
  const canCreate = can('products.create')
  const canUpdate = can('products.update')
  const canDelete = can('products.delete')
  const canManageCategories = canCreate || canUpdate || canDelete

  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ products: [], summary: null, meta: null })
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [statusBusy, setStatusBusy] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => (current.q === query ? current : { ...current, q: query }))
      setPage(1)
    }, 260)
    return () => clearTimeout(timer)
  }, [query])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listCatalogueProducts({
        q: filters.q.trim() || undefined,
        status: filters.status,
        categoryId: filters.categoryId === 'all' ? undefined : filters.categoryId,
        flag: filters.flag === 'all' ? undefined : filters.flag,
        page,
        limit: 24,
      })
      setData(result)
    } catch (loadError) {
      setError(loadError?.message || 'The catalogue could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [filters, page])

  const loadCategories = useCallback(async () => {
    try {
      setCategories(await adminApi.listProductCategories())
    } catch {
      // The product grid still works without the category filter.
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    loadCategories()
  }, [loadCategories])

  const summary = data.summary ?? { total: 0, ACTIVE: 0, DRAFT: 0, ARCHIVED: 0, soldOut: 0, seasonal: 0 }
  const limit = Number(entitlements?.limits?.products ?? -1)
  const atLimit = limit >= 0 && summary.total >= limit

  const openNew = () => {
    setEditingProduct(null)
    setDialogOpen(true)
  }

  const openEdit = (product) => {
    setEditingProduct(product)
    setDialogOpen(true)
  }

  const searchFlags = useMemo(
    () => [
      { value: 'all', label: 'All flags' },
      { value: 'featured', label: 'Featured' },
      { value: 'trending', label: 'Trending' },
      { value: 'bestseller', label: 'Best-selling' },
      { value: 'newArrival', label: 'New arrivals' },
      { value: 'soldOut', label: 'Sold out' },
    ],
    [],
  )

  const changeStatus = async (product, status) => {
    setStatusBusy(product.id)
    setError('')
    try {
      await adminApi.updateCatalogueProductStatus(product.id, status)
      setFeedback(
        status === 'ACTIVE'
          ? `“${product.name}” is live on the storefront.`
          : status === 'ARCHIVED'
            ? `“${product.name}” was archived.`
            : `“${product.name}” was moved back to draft.`,
      )
      await load()
    } catch (statusError) {
      setError(statusError?.message || 'That status could not be changed.')
    } finally {
      setStatusBusy('')
    }
  }

  const remove = async (product) => {
    const approved = await confirm({
      title: `Delete “${product.name}”?`,
      description: 'The cake will leave the catalogue. Existing orders keep their item details.',
      confirmLabel: 'Delete cake',
    })
    if (!approved) return
    setStatusBusy(product.id)
    setError('')
    try {
      await adminApi.deleteCatalogueProduct(product.id)
      setFeedback(`“${product.name}” was deleted.`)
      await Promise.all([load(), loadCategories()])
    } catch (deleteError) {
      setError(deleteError?.message || 'That cake could not be deleted.')
    } finally {
      setStatusBusy('')
    }
  }

  const onSaved = async (saved) => {
    setDialogOpen(false)
    setEditingProduct(null)
    setFeedback(`“${saved?.name ?? 'Cake'}” was saved.`)
    await Promise.all([load(), loadCategories()])
  }

  return (
    <div className="min-h-screen bg-canvas pb-20">
      <div className="border-b border-line/60 bg-paper/60">
        <Container>
          <div className="flex flex-col gap-5 py-10 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <Eyebrow rule>Catalogue</Eyebrow>
              <h1 className="mt-4 font-display text-[clamp(2.2rem,4vw,3.2rem)] leading-[1.05] text-ink">
                Cakes & variations
              </h1>
              <p className="mt-3 max-w-2xl text-[0.92rem] leading-relaxed text-muted">
                Publish the menu, shape variations and their add-on prices, and retire cakes that
                need a rest. The storefront only shows cakes that are published and in season.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                icon={RefreshCw}
                onClick={() => {
                  load()
                  loadCategories()
                }}
                loading={loading}
              >
                Refresh
              </Button>
              {canCreate ? (
                <Button variant="brand" size="sm" icon={Plus} onClick={openNew} disabled={atLimit}>
                  Add a cake
                </Button>
              ) : null}
            </div>
          </div>
        </Container>
      </div>

      <Container>
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: 'Cakes', value: summary.total, icon: Cake },
            { label: 'Published', value: summary.ACTIVE, icon: Sparkles },
            { label: 'Drafts', value: summary.DRAFT, icon: Pencil },
            { label: 'Sold out', value: summary.soldOut, icon: X },
            { label: 'Seasonal', value: summary.seasonal, icon: CalendarClock },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg border border-line/70 bg-paper px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[0.64rem] uppercase tracking-[0.16em] text-muted">{stat.label}</p>
                <stat.icon className="size-4 text-brand/70" strokeWidth={1.5} />
              </div>
              <p className="mt-2 font-display text-2xl text-ink">{stat.value ?? 0}</p>
            </div>
          ))}
        </div>

        {canManageCategories ? (
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg border border-line/70 bg-paper px-4 py-4">
            <span className="flex size-10 items-center justify-center rounded-full bg-sand/50 text-brand">
              <Layers className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.78rem] font-medium text-ink">Category management</p>
              <p className="text-[0.72rem] text-muted">
                {categories.length} menu section{categories.length === 1 ? '' : 's'} · names,
                descriptions and order appear on the storefront.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              icon={Layers}
              onClick={() => setCategoriesOpen(true)}
            >
              Manage categories
            </Button>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              className="pl-10"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search cakes, descriptions or tags"
            />
          </div>
          <Select
            className="h-12 w-auto min-w-[10rem]"
            value={filters.status}
            onChange={(event) => {
              setFilters((current) => ({ ...current, status: event.target.value }))
              setPage(1)
            }}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Published</option>
            <option value="DRAFT">Drafts</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          <Select
            className="h-12 w-auto min-w-[10rem]"
            value={filters.categoryId}
            onChange={(event) => {
              setFilters((current) => ({ ...current, categoryId: event.target.value }))
              setPage(1)
            }}
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select
            className="h-12 w-auto min-w-[9rem]"
            value={filters.flag}
            onChange={(event) => {
              setFilters((current) => ({ ...current, flag: event.target.value }))
              setPage(1)
            }}
          >
            {searchFlags.map((flag) => (
              <option key={flag.value} value={flag.value}>
                {flag.label}
              </option>
            ))}
          </Select>
        </div>

        {atLimit ? (
          <Notice tone="warning" title="Plan limit reached" className="mt-4">
            Your plan allows {limit} cakes. Archive or delete a cake, or ask the platform team to
            upgrade before adding more.
          </Notice>
        ) : null}
        {feedback ? (
          <Notice tone="success" className="mt-4">{feedback}</Notice>
        ) : null}
        {error ? (
          <Notice tone="danger" title="Something went wrong" className="mt-4">{error}</Notice>
        ) : null}

        {loading && data.products.length === 0 ? (
          <div className="flex items-center justify-center gap-3 py-24 text-[0.7rem] uppercase tracking-[0.2em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" /> Loading the menu
          </div>
        ) : data.products.length === 0 ? (
          <EmptyState
            icon={Cake}
            title={summary.total === 0 ? 'The menu is empty' : 'No cakes match those filters'}
            description={
              summary.total === 0
                ? 'Add your first cake, give it a base price and variations, then publish it.'
                : 'Try clearing the search or choosing another status.'
            }
            action={
              canCreate && summary.total === 0 ? (
                <Button variant="brand" icon={Plus} onClick={openNew}>
                  Add your first cake
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.products.map((product) => {
              const meta = STATUS_META[product.status] ?? STATUS_META.DRAFT
              return (
                <article
                  key={product.id}
                  className="group flex flex-col overflow-hidden rounded-lg border border-line/70 bg-paper transition-shadow hover:shadow-soft"
                >
                  <div className="relative aspect-[4/3] bg-sand/40">
                    {product.images?.[0]?.url ? (
                      <img
                        src={assetUrl(product.images[0].url)}
                        alt={product.images[0].alt || product.name}
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted/50">
                        <Cake className="size-10" strokeWidth={1} />
                      </div>
                    )}
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      {!product.availability?.isAvailable ? <Badge tone="danger">Sold out</Badge> : null}
                      {product.availability?.seasonal ? <Badge tone="info">Seasonal</Badge> : null}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col gap-3 px-4 py-4">
                    <div>
                      <p className="text-[0.62rem] uppercase tracking-[0.16em] text-brand">
                        {product.category?.name ?? 'Uncategorised'}
                      </p>
                      <h2 className="mt-1 font-display text-xl leading-snug text-ink">{product.name}</h2>
                      <p className="mt-1.5 text-[0.78rem] text-muted">
                        {formatINR(product.priceRange?.minPaise ?? product.basePricePaise)}
                        {product.priceRange && product.priceRange.maxPaise > product.priceRange.minPaise
                          ? ` – ${formatINR(product.priceRange.maxPaise)}`
                          : ''}
                        <span className="text-muted/70">
                          {' '}· {product.options?.length ?? 0}{' '}
                          {product.options?.length === 1 ? 'variation' : 'variations'}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {product.flags?.featured ? <Badge tone="champagne"><Star className="size-2.5" /> Featured</Badge> : null}
                      {product.flags?.trending ? <Badge tone="outline">Trending</Badge> : null}
                      {product.flags?.bestseller ? <Badge tone="sand">Best-selling</Badge> : null}
                      {product.flags?.newArrival ? <Badge tone="outline">New</Badge> : null}
                    </div>

                    <p className="text-[0.72rem] text-muted">
                      {preparationNotice(
                        product.preparationHours ?? (product.preparationDays ?? 3) * 24,
                      )}
                      {product.servesMin ? ` · serves ${product.servesMin}${product.servesMax ? `–${product.servesMax}` : '+'}` : ''}
                    </p>
                    {product.pairings?.length ? (
                      <p className="truncate text-[0.7rem] text-muted">
                        Little extras: {product.pairings.map((pairing) => pairing.name).join(', ')}
                      </p>
                    ) : null}

                    <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
                      <Button size="sm" variant="outline" icon={Pencil} onClick={() => openEdit(product)} disabled={!canUpdate}>
                        Edit
                      </Button>
                      {canUpdate ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={product.status === 'ACTIVE' ? Archive : Upload}
                          onClick={() => changeStatus(product, product.status === 'ACTIVE' ? 'DRAFT' : 'ACTIVE')}
                          loading={statusBusy === product.id}
                        >
                          {product.status === 'ACTIVE' ? 'Unpublish' : 'Publish'}
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => remove(product)}
                          className="ml-auto flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                          aria-label={`Delete ${product.name}`}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {data.meta && data.meta.pages > 1 ? (
          <div className="mt-8 flex items-center justify-between gap-3 border-t border-line/60 pt-5">
            <p className="text-[0.75rem] text-muted">
              Page {data.meta.page} of {data.meta.pages} · {data.meta.total} cakes
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                icon={ChevronLeft}
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                trailingIcon={ChevronRight}
                disabled={page >= data.meta.pages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </Container>

      {dialogOpen ? (
        <ProductDialog
          open={dialogOpen}
          product={editingProduct}
          categories={categories}
          defaultCategoryId={filters.categoryId === 'all' ? '' : filters.categoryId}
          canManage={canCreate || canUpdate}
          onClose={() => {
            setDialogOpen(false)
            setEditingProduct(null)
          }}
          onSaved={onSaved}
        />
      ) : null}

      {canManageCategories ? (
        <CategoriesDialog
          open={categoriesOpen}
          categories={categories}
          canManage={canCreate || canUpdate}
          canDelete={canDelete}
          onClose={() => setCategoriesOpen(false)}
          onChanged={async () => {
            await Promise.all([loadCategories(), load()])
          }}
        />
      ) : null}
    </div>
  )
}
