import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from '../lib/router'
import {
  ArrowLeft,
  ArrowRight,
  Baby,
  Briefcase,
  Cake,
  CalendarDays,
  Check,
  Gem,
  Heart,
  ImagePlus,
  Info,
  Leaf,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Button } from '../../design-system/components/buttons/Button'
import { OptionCard } from '../../design-system/components/forms/OptionCard'
import { Stepper } from '../../design-system/components/forms/Stepper'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { Notice } from '../../design-system/components/feedback/Notice'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { formatLongDate, addDays, fromISODate, startOfDay, toISODate } from '../../design-system/utilities/dates'
import { readJSON, removeKey, writeJSON } from '../../design-system/utilities/storage'
import { cn } from '../../design-system/utilities/cn'
import { tenantStorageKey } from '../../lib/tenant'
import { createCustomRequest } from '../lib/customRequests'
import { prepareReferenceImage } from '../lib/imageUpload'
import { shopApi } from '../lib/api'
import { isPhoneValid } from '../lib/pricing'
import { photo, photos } from '../data/images'
import { useCatalog } from '../lib/CatalogContext'
import { useCustomerAuth } from '../lib/CustomerAuthContext'
import { GoogleSignInButton } from '../components/GoogleSignInButton'

const DRAFT_KEY = 'atelier.customDraft.v1'
const draftKey = () => tenantStorageKey(DRAFT_KEY)
const MAX_REFERENCES = 3
const MAX_FILE_SIZE = 5 * 1024 * 1024

const STEPS = [
  {
    label: 'Event',
    short: 'Event',
    title: 'What are we celebrating?',
    description: 'Pick the occasion, date and rough guest count. We can refine the rest together.',
  },
  {
    label: 'Cake',
    short: 'Cake',
    title: 'Choose the cake.',
    description: 'Size, shape, flavour and egg preference. We suggest a size from your guest count.',
  },
  {
    label: 'Design',
    short: 'Design',
    title: 'Set the look.',
    description: 'Pick a starting theme, a palette, tiers, a message and the story behind it.',
  },
  {
    label: 'Pickup',
    short: 'Pickup',
    title: 'Pickup, budget and photos.',
    description: 'Choose a pickup window and a budget range. Add up to three reference photos if you like.',
  },
  {
    label: 'Review',
    short: 'Review',
    title: 'Check and send.',
    description: 'Confirm your details. We will review the brief and send a quotation within 24 hours.',
  },
]

const OCCASIONS = [
  { value: 'Birthday', icon: Cake, hint: 'Milestones, candles, a favourite person.' },
  { value: 'Anniversary', icon: Heart, hint: 'A quiet dinner or a loud celebration.' },
  { value: 'Wedding', icon: Gem, hint: 'Engagement, wedding or reception.' },
  { value: 'Baby shower', icon: Baby, hint: 'A welcome, a naming, a new beginning.' },
  { value: 'Corporate', icon: Briefcase, hint: 'Launch, thank-you or team moment.' },
  { value: 'Just because', icon: Sparkles, hint: 'No occasion needed.' },
]

const SERVING_OPTIONS = [
  { value: 10, label: '10', hint: '4–5" round' },
  { value: 20, label: '20', hint: '6–7" round' },
  { value: 30, label: '30', hint: '8" round' },
  { value: 50, label: '50', hint: 'Two tiers' },
  { value: 75, label: '75', hint: 'Two to three tiers' },
  { value: 100, label: '100', hint: 'Three tiers' },
]

const OCCASION_ICONS = {
  birthday: Cake,
  anniversary: Heart,
  wedding: Gem,
  'baby shower': Baby,
  corporate: Briefcase,
  'just because': Sparkles,
}

function occasionIcon(name) {
  return OCCASION_ICONS[String(name ?? '').trim().toLowerCase()] ?? Cake
}

const SIZES = [
  { value: '0.5 kg', meta: 'Serves 4–6', note: 'A small, considered cake.' },
  { value: '1 kg', meta: 'Serves 8–10', note: 'The everyday celebration size.' },
  { value: '1.5 kg', meta: 'Serves 12–15', note: 'A generous single tier.' },
  { value: '2 kg', meta: 'Serves 18–22', note: 'Room for a little theatre.' },
  { value: '3 kg', meta: 'Serves 25–30', note: 'A proper gathering.' },
]

const SHAPES = [
  { value: 'Round', meta: 'Soft, classic, endlessly versatile.' },
  { value: 'Square', meta: 'Clean lines and crisp edges.' },
  { value: 'Heart', meta: 'A little romantic, never childish.' },
  { value: 'Sculpted', meta: 'Something more architectural.' },
]

const FLAVOURS = [
  { value: 'Chocolate', meta: 'Single-origin cocoa, dark ganache, a grown-up crumb.' },
  { value: 'Vanilla bean', meta: 'Madagascar vanilla, cultured butter, barely sweet.' },
  { value: 'Red velvet', meta: 'Cocoa-kissed crumb with cream-cheese frosting.' },
  { value: 'Pistachio & rose', meta: 'Toasted pistachio, a whisper of rose, fresh berries.' },
  { value: 'Lemon & elderflower', meta: 'Bright, floral and made for warm afternoons.' },
  { value: 'Coffee & walnut', meta: 'Espresso soak, toasted walnut, burnt-sugar cream.' },
]

const EGG_OPTIONS = [
  { value: 'Eggless', meta: 'A small surcharge may apply.' },
  { value: 'Contains egg', meta: 'The house crumb, as it was written.' },
]

const THEMES = [
  {
    value: 'Garden romance',
    meta: 'Soft petals, garden roses, a little wildness.',
    image: photo(photos.tieredRoses, 900),
  },
  {
    value: 'Modern minimal',
    meta: 'Clean lines, negative space, one strong gesture.',
    image: photo(photos.chocolateDripWhite, 900),
  },
  {
    value: 'Playful colour',
    meta: 'Confetti, buttercream, a sense of humour.',
    image: photo(photos.confettiCake, 900),
  },
  {
    value: 'Golden hour',
    meta: 'Champagne, berries, warm light and a little gold leaf.',
    image: photo(photos.berryTier, 900),
  },
]

const COLOURS = [
  { name: 'Ivory', hex: '#F7F2EA' },
  { name: 'Blush', hex: '#E7C6C2' },
  { name: 'Burgundy', hex: '#873F49' },
  { name: 'Champagne', hex: '#D7BFA5' },
  { name: 'Sage', hex: '#9AA88C' },
  { name: 'Cocoa', hex: '#4A2F2A' },
  { name: 'Sky', hex: '#BFD4DC' },
  { name: 'Butter', hex: '#EFDCA8' },
]

const TIERS = [
  { value: '1', label: 'Single tier', meta: 'Intimate and composed.' },
  { value: '2', label: 'Two tiers', meta: 'A little occasion energy.' },
  { value: '3', label: 'Three tiers', meta: 'A centrepiece.' },
]

function parseServes(text) {
  const numbers = String(text ?? '')
    .match(/\d+(?:\.\d+)?/g)
    ?.map(Number)
  if (!numbers?.length) return null
  return { min: Math.min(...numbers), max: Math.max(...numbers) }
}

function autoSizeForGuests(guests, sizes) {
  const list = Array.isArray(sizes) ? sizes : []
  if (!list.length) return ''
  const count = Number(guests) || 0
  const sized = list
    .map((size, index) => {
      const range = parseServes(`${size.meta ?? ''} ${size.note ?? ''}`)
      return { size, index, max: range?.max ?? null }
    })
    .filter((entry) => entry.max != null)
    .sort((a, b) => a.max - b.max || a.index - b.index)
  if (sized.length && count > 0) {
    const fit = sized.find((entry) => entry.max >= count)
    if (fit) return fit.size.value
    return sized[sized.length - 1].size.value
  }
  return list[0].value
}

function autoTiersForGuests(guests) {
  const count = Number(guests) || 0
  if (count > 75) return '3'
  if (count > 30) return '2'
  return '1'
}

const defaultForm = {
  name: '',
  phone: '',
  email: '',
  occasion: '',
  eventDate: '',
  servings: 20,
  size: '1 kg',
  shape: 'Round',
  flavour: '',
  egg: 'Eggless',
  dietary: '',
  theme: '',
  colours: [],
  tiers: '1',
  message: '',
  description: '',
  budgetMin: 2000,
  budgetMax: 3500,
  pickupDate: '',
  pickupSlot: '',
  notes: '',
  referenceNames: [],
}

function rupees(value) {
  return `₹${Number(value).toLocaleString('en-IN')}`
}

function budgetGuidance(max) {
  if (max < 2000) return 'A single-tier cake with considered but simple detailing.'
  if (max < 3000) return 'A generous single tier, or a small two-tier design.'
  if (max < 4500) return 'A two-tier design with premium finishing and fresh flowers.'
  return 'A multi-tier commission with room for elaborate detailing.'
}

function CakePreview({ form, colours = COLOURS }) {
  const tiers = Math.max(1, Math.min(3, Number(form.tiers) || 1))
  const colour = colours.find((entry) => entry.name === form.colours[0])?.hex ?? '#E9DCCB'
  const widths = tiers === 1 ? [168] : tiers === 2 ? [130, 184] : [106, 150, 198]
  const heights = tiers === 1 ? [74] : tiers === 2 ? [54, 76] : [42, 58, 78]

  return (
    <div className="rounded-md border border-line/60 bg-sand/40 p-5">
      <div className="flex h-44 flex-col items-center justify-end">
        {widths.map((width, index) => (
          <div
            key={`${width}-${index}`}
            className="relative -mb-px rounded-t-[35%] border border-ink/20"
            style={{
              width,
              height: heights[index],
              backgroundColor: colour,
              boxShadow: 'inset 0 -4px 0 rgba(255,255,255,0.18)',
            }}
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-2 top-1.5 h-px bg-white/45"
            />
          </div>
        ))}
        <div className="h-1.5 w-[13.5rem] rounded-full bg-ink/20" />
        <div className="mt-1 h-2 w-24 rounded-[50%] bg-ink/10 blur-[1px]" />
      </div>
      <div className="mt-3 border-t border-line/60 pt-3 text-center">
        <p className="text-[0.58rem] uppercase tracking-[0.16em] text-muted">Inscription preview</p>
        <p className="mt-1.5 min-h-7 font-editorial text-xl italic leading-snug text-ink">
          {form.message || 'Your message here'}
        </p>
        <p className="mt-2 text-[0.64rem] text-muted">
          {form.tiers === '1' ? 'Single tier' : `${form.tiers} tiers`} ·{' '}
          {form.colours.length ? form.colours.join(', ') : 'Palette to be chosen'}
        </p>
      </div>
    </div>
  )
}

function SummaryItem({ label, value }) {
  if (!value) return null
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="text-right text-ink">{value}</dd>
    </div>
  )
}

export function CustomCakePage() {
  useDocumentMeta(
    'The custom atelier — The Cake Atelier',
    'Design a bespoke cake with The Cake Atelier. Share your occasion, flavour, palette and inspiration; receive a versioned quotation within 24 hours.',
  )

  const navigate = useNavigate()
  const { shop } = useCatalog()
  const { status: customerStatus, customer } = useCustomerAuth()
  const customCake = shop?.customCake
  const occasionOptions = (customCake?.occasions?.length ? customCake.occasions : OCCASIONS).map(
    (entry) => ({
      value: entry.value,
      icon: entry.icon ?? occasionIcon(entry.value),
      hint: entry.hint ?? '',
    }),
  )
  const servingOptions = customCake?.servings?.length ? customCake.servings : SERVING_OPTIONS
  const flavourOptions = customCake?.flavours?.length ? customCake.flavours : FLAVOURS
  const shapeOptions = customCake?.shapes?.length ? customCake.shapes : SHAPES
  const sizeOptions = customCake?.sizes?.length ? customCake.sizes : SIZES
  const themeOptions = customCake?.themes?.length ? customCake.themes : THEMES
  const colourOptions = customCake?.colours?.length ? customCake.colours : COLOURS
  const customLeadDays = Number.isFinite(Number(customCake?.leadDays))
    ? Math.max(0, Number(customCake.leadDays))
    : 3
  const shopLeadDays = Math.max(0, Number(shop?.checkout?.preparationLeadDays) || 0)
  const effectiveLeadDays = Math.max(customLeadDays, shopLeadDays)
  const maxAdvanceDays = Math.max(1, Number(shop?.checkout?.maxAdvanceDays) || 21)
  const lookaheadDays = Math.min(100, Math.max(21, maxAdvanceDays + 1))
  const [initialDraft] = useState(() => readJSON(draftKey(), null))
  const [form, setForm] = useState(() => {
    const saved = initialDraft?.form ?? {}
    const firstServings = servingOptions[0]?.value ?? defaultForm.servings
    const servings = saved.servings ?? firstServings
    const savedSize = sizeOptions.some((entry) => entry.value === saved.size) ? saved.size : ''
    const savedTheme = themeOptions.some((entry) => entry.value === saved.theme) ? saved.theme : ''
    const allowedColours = new Set(colourOptions.map((entry) => entry.name))
    const colours = Array.isArray(saved.colours)
      ? saved.colours.filter((name) => allowedColours.has(name))
      : []
    return {
      ...defaultForm,
      servings,
      budgetMin: Math.round((customCake?.budgetMinPaise ?? 200000) / 100),
      budgetMax: Math.round((customCake?.budgetMaxPaise ?? 350000) / 100),
      ...saved,
      size: savedSize || autoSizeForGuests(servings, sizeOptions),
      theme: savedTheme,
      colours,
      tiers: saved.tiers || autoTiersForGuests(servings),
    }
  })
  const [step, setStep] = useState(() =>
    Math.max(0, Math.min(STEPS.length - 1, Number(initialDraft?.step) || 0)),
  )
  const [restored, setRestored] = useState(Boolean(initialDraft?.form))
  const [errors, setErrors] = useState({})
  const [references, setReferences] = useState([])
  const [dragging, setDragging] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [pickupDays, setPickupDays] = useState([])
  const [pickupLoading, setPickupLoading] = useState(true)
  const [pickupError, setPickupError] = useState(null)
  const [pickupNonce, setPickupNonce] = useState(0)
  const [preparingImages, setPreparingImages] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const referencesRef = useRef(references)
  const wizardRef = useRef(null)

  useEffect(() => {
    if (customerStatus !== 'authenticated' || !customer) return
    setForm((current) => ({
      ...current,
      name: current.name || customer.name || '',
      phone: current.phone || customer.phone || '',
      email: current.email || customer.email || '',
    }))
  }, [customerStatus, customer])

  const eventMin = useMemo(
    () => toISODate(addDays(startOfDay(new Date()), effectiveLeadDays)),
    [effectiveLeadDays],
  )
  const eventMax = useMemo(
    () => toISODate(addDays(startOfDay(new Date()), maxAdvanceDays)),
    [maxAdvanceDays],
  )

  useEffect(() => {
    let active = true
    setPickupLoading(true)
    setPickupError(null)
    shopApi
      .getPickupDays(lookaheadDays)
      .then((days) => {
        if (!active) return
        setPickupDays(
          days.map((day) => ({
            iso: day.date,
            date: fromISODate(day.date),
            slots: day.slots.map((slot) => ({
              id: slot.id,
              label: slot.label,
              left: slot.left,
              available: slot.available,
            })),
          })),
        )
      })
      .catch((error) => {
        if (active) setPickupError(error?.message || 'Pickup dates could not be loaded.')
      })
      .finally(() => {
        if (active) setPickupLoading(false)
      })
    return () => {
      active = false
    }
  }, [pickupNonce, lookaheadDays])

  const availablePickupDays = useMemo(() => {
    if (!form.eventDate) return []
    const eventDate = fromISODate(form.eventDate)
    if (!eventDate) return []
    const allowed = new Set([form.eventDate, toISODate(addDays(eventDate, -1))])
    return pickupDays
      .filter((day) => allowed.has(day.iso))
      .filter((day) => day.slots.some((slot) => slot.available !== false && slot.left > 0))
      .sort((a, b) => (a.iso < b.iso ? -1 : 1))
  }, [pickupDays, form.eventDate])

  const selectedDay = availablePickupDays.find((day) => day.iso === form.pickupDate) ?? null

  const missingReferenceNames = form.referenceNames.filter(
    (name) => !references.some((reference) => reference.name === name),
  )

  useEffect(() => {
    writeJSON(draftKey(), { form, step })
  }, [form, step])

  useEffect(() => {
    referencesRef.current = references
  }, [references])

  useEffect(() => {
    return () => {
      referencesRef.current.forEach((reference) => URL.revokeObjectURL(reference.preview))
    }
  }, [])

  useEffect(() => {
    if (!form.eventDate) return
    if (availablePickupDays.length === 0) {
      if (form.pickupDate || form.pickupSlot) {
        setForm((current) => ({ ...current, pickupDate: '', pickupSlot: '' }))
      }
      return
    }
    if (!availablePickupDays.some((day) => day.iso === form.pickupDate)) {
      const fallback = availablePickupDays[availablePickupDays.length - 1]
      setForm((current) => ({ ...current, pickupDate: fallback.iso, pickupSlot: '' }))
    }
  }, [availablePickupDays, form.eventDate, form.pickupDate, form.pickupSlot])

  useEffect(() => {
    if (!form.pickupSlot) return
    const slot = selectedDay?.slots.find((entry) => entry.id === form.pickupSlot)
    if (!slot || slot.available === false || slot.left <= 0) {
      setForm((current) => ({ ...current, pickupSlot: '' }))
    }
  }, [selectedDay, form.pickupSlot])

  useEffect(() => {
    if (step === 0) return
    wizardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [step])

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    setRestored(false)
  }

  function updateMany(patch) {
    setForm((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      const next = { ...current }
      for (const key of Object.keys(patch)) delete next[key]
      return next
    })
    setRestored(false)
  }

  function chooseServings(value) {
    updateMany({
      servings: value,
      size: autoSizeForGuests(value, sizeOptions),
      tiers: autoTiersForGuests(value),
    })
  }

  function toggleColour(name) {
    if (form.colours.includes(name)) {
      update(
        'colours',
        form.colours.filter((entry) => entry !== name),
      )
      return
    }
    if (form.colours.length >= 3) {
      toast.info('Three colours is the sweet spot', {
        description: 'Remove one before adding another — we’ll balance the palette together.',
      })
      return
    }
    update('colours', [...form.colours, name])
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList ?? [])
    if (!files.length) return

    const remaining = MAX_REFERENCES - references.length
    if (remaining <= 0) {
      toast.info('Three references is plenty', { description: 'Remove an image to add another.' })
      return
    }

    const candidates = files.slice(0, remaining).filter((file) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        toast.error(`${file.name} isn’t a supported image`, { description: 'Use JPG, PNG or WebP.' })
        return false
      }
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`${file.name} is too large`, { description: 'Keep each image under 5 MB.' })
        return false
      }
      return true
    })

    if (!candidates.length) return
    setPreparingImages(true)
    try {
      const accepted = (
        await Promise.all(
          candidates.map(async (file) => {
            try {
              const prepared = await prepareReferenceImage(file)
              return {
                name: file.name,
                preview: URL.createObjectURL(file),
                dataUrl: prepared.dataUrl,
              }
            } catch (error) {
              toast.error(`${file.name} could not be prepared`, {
                description: error?.message || 'Try another JPG, PNG or WebP image.',
              })
              return null
            }
          }),
        )
      ).filter(Boolean)

      if (!accepted.length) return
      setReferences((current) => [...current, ...accepted])
      setForm((current) => ({
        ...current,
        referenceNames: [...current.referenceNames, ...accepted.map((reference) => reference.name)],
      }))
      setRestored(false)
    } finally {
      setPreparingImages(false)
    }
  }

  function removeReference(index) {
    const target = references[index]
    if (!target) return
    URL.revokeObjectURL(target.preview)
    setReferences((current) => current.filter((_, entryIndex) => entryIndex !== index))
    setForm((current) => ({
      ...current,
      referenceNames: current.referenceNames.filter((name) => name !== target.name),
    }))
  }

  function removeSavedReferenceName(name) {
    setForm((current) => ({
      ...current,
      referenceNames: current.referenceNames.filter((entry) => entry !== name),
    }))
  }

  function validateStep(index) {
    const next = {}
    if (index === 0) {
      if (!form.occasion) next.occasion = 'Choose the closest occasion.'
      if (!form.eventDate) next.eventDate = 'Choose your event date.'
      else if (form.eventDate < eventMin) {
        next.eventDate = `We need at least ${effectiveLeadDays} ${effectiveLeadDays === 1 ? 'day' : 'days'} to prepare a custom cake.`
      } else if (form.eventDate > eventMax) {
        next.eventDate = `Custom cakes can be booked up to ${maxAdvanceDays} days ahead.`
      }
      if (!form.servings) next.servings = 'Choose an approximate number of servings.'
    }
    if (index === 1) {
      if (!form.size) next.size = 'Choose a size.'
      if (!form.shape) next.shape = 'Choose a shape.'
      if (!form.flavour) next.flavour = 'Choose a flavour direction.'
      if (!form.egg) next.egg = 'Let us know about eggs.'
    }
    if (index === 2) {
      if (!form.theme) next.theme = 'Choose a starting theme.'
      if (!form.colours.length) next.colours = 'Choose at least one colour.'
      if (!form.tiers) next.tiers = 'Choose the number of tiers.'
      if (form.message.length > 60) next.message = 'Keep the inscription under 60 characters.'
    }
    if (index === 3) {
      if (!form.pickupDate) next.pickupDate = 'Choose a pickup date.'
      if (!form.pickupSlot) next.pickupSlot = 'Choose a pickup window.'
      if (form.budgetMin > form.budgetMax - 250) next.budget = 'Leave a little room between the range.'
    }
    if (index === 4) {
      if (customerStatus !== 'authenticated') {
        next.account = 'Sign in with Google to send your request.'
      }
      if (form.name.trim().length < 2) next.name = 'Tell us who the request is for.'
      if (!isPhoneValid(form.phone.replace(/\D/g, '').slice(-10))) {
        next.phone = 'Enter a valid 10-digit mobile number.'
      }
      if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
        next.email = 'Enter a valid email address, or leave it blank.'
      }
      if (!agreed) {
        next.agreed = 'Please acknowledge that this is a request, not a confirmed order.'
      }
    }

    setErrors(next)
    return next
  }

  function firstIssue(issues) {
    return Object.values(issues ?? {}).find(Boolean) ?? ''
  }

  function next() {
    const issues = validateStep(step)
    if (Object.keys(issues).length > 0) {
      toast.error(firstIssue(issues), { description: 'Check the highlighted field.' })
      return
    }
    setStep((current) => Math.min(STEPS.length - 1, current + 1))
  }

  function back() {
    setErrors({})
    setStep((current) => Math.max(0, current - 1))
  }

  function goToStep(index) {
    setErrors({})
    setStep(index)
  }

  function resetForm() {
    const firstServings = servingOptions[0]?.value ?? defaultForm.servings
    return {
      ...defaultForm,
      servings: firstServings,
      size: autoSizeForGuests(firstServings, sizeOptions),
      tiers: autoTiersForGuests(firstServings),
      budgetMin: Math.round((customCake?.budgetMinPaise ?? 200000) / 100),
      budgetMax: Math.round((customCake?.budgetMaxPaise ?? 350000) / 100),
    }
  }

  function discardDraft() {
    removeKey(draftKey())
    setForm(resetForm())
    setStep(0)
    setErrors({})
    setAgreed(false)
    setRestored(false)
    references.forEach((reference) => URL.revokeObjectURL(reference.preview))
    setReferences([])
    toast.success('Draft cleared')
  }

  async function submit() {
    for (let index = 0; index < STEPS.length; index += 1) {
      const issues = validateStep(index)
      if (Object.keys(issues).length > 0) {
        setStep(index)
        toast.error(firstIssue(issues), { description: 'Check the highlighted field.' })
        return
      }
    }

    setSubmitting(true)
    setSubmitError('')
    try {
      const request = await createCustomRequest({
        customer: {
          name: form.name.trim(),
          phone: form.phone.replace(/\D/g, '').slice(-10),
          email: form.email.trim() || undefined,
        },
        occasion: form.occasion,
        eventDate: form.eventDate,
        servings: Number(form.servings),
        size: form.size,
        shape: form.shape,
        flavour: form.flavour,
        egg: form.egg,
        dietary: form.dietary.trim() || undefined,
        theme: form.theme,
        colours: form.colours,
        tiers: form.tiers,
        message: form.message.trim() || undefined,
        description: form.description.trim() || undefined,
        budgetMinPaise: Math.round(Number(form.budgetMin) * 100),
        budgetMaxPaise: Math.round(Number(form.budgetMax) * 100),
        pickup: { date: form.pickupDate, windowId: form.pickupSlot },
        notes: form.notes.trim() || undefined,
        images: references
          .filter((reference) => reference.dataUrl)
          .map((reference) => ({ name: reference.name, dataUrl: reference.dataUrl })),
      })

      removeKey(draftKey())
      navigate(`/custom-cakes/request/${request.code}`, { state: { justSubmitted: true } })
    } catch (error) {
      setSubmitError(error?.message || 'We could not send your brief. Please try again.')
      setStep(STEPS.length - 1)
    } finally {
      setSubmitting(false)
    }
  }

  function saveDraft() {
    writeJSON(draftKey(), { form, step })
    setRestored(false)
    toast.success('Draft saved', { description: 'Pick up where you left off on this device.' })
  }

  const currentStep = STEPS[step]
  const selectedTheme = themeOptions.find((theme) => theme.value === form.theme)
  const selectedFlavour = flavourOptions.find((flavour) => flavour.value === form.flavour)
  const budgetLabel = `${rupees(form.budgetMin)} – ${rupees(form.budgetMax)}`
  const pickupLabel = form.pickupDate
    ? formatLongDate(fromISODate(form.pickupDate))
    : 'To be chosen'

  return (
    <div>
      <PageHeader
        eyebrow="The custom atelier"
        title="A cake that could only be yours."
        description="Tell us what you’re imagining in five short steps. We’ll review it and send a quotation within 24 hours. No payment is taken until you approve it."
      >
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.68rem] uppercase tracking-[0.12em] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-3.5 text-brand" /> {effectiveLeadDays} days’ notice
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Leaf className="size-3.5 text-brand" /> Eggless options
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Info className="size-3.5 text-brand" /> Quote within 24 hours
          </span>
        </div>
      </PageHeader>

      <Container className="py-8 sm:py-10">
        <Stepper steps={STEPS} current={step} onStepClick={goToStep} className="mb-8" />

        {restored ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-info/25 bg-info/[0.05] px-4 py-3">
            <p className="text-[0.74rem] text-ink">
              We restored the draft saved on this device.
              {missingReferenceNames.length
                ? ' Reference photos need to be re-attached for preview.'
                : ''}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={discardDraft}
                className="text-[0.64rem] uppercase tracking-[0.12em] text-muted hover:text-danger"
              >
                Start over
              </button>
              <button
                type="button"
                onClick={() => setRestored(false)}
                aria-label="Dismiss draft notice"
                className="text-muted hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        ) : null}

        <div ref={wizardRef} className="grid scroll-mt-28 gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-10">
          <section className="rounded-md border border-line/70 bg-paper p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b border-line/60 pb-5">
              <div>
                <p className="text-[0.6rem] font-medium uppercase tracking-[0.18em] text-brand">
                  Step {String(step + 1).padStart(2, '0')} / {String(STEPS.length).padStart(2, '0')}
                </p>
                <h2 className="mt-2 font-display text-[clamp(1.5rem,2.8vw,2rem)] font-normal text-ink">
                  {currentStep.title}
                </h2>
                <p className="mt-1.5 max-w-xl text-[0.8rem] leading-relaxed text-muted">
                  {currentStep.description}
                </p>
              </div>
              <button
                type="button"
                onClick={saveDraft}
                className="hidden shrink-0 text-[0.62rem] uppercase tracking-[0.12em] text-muted hover:text-brand sm:block"
              >
                Save draft
              </button>
            </div>

            <div className="pt-5">
              {step === 0 ? (
                <div className="space-y-6">
                  <div>
                    <div className="mb-3 flex items-baseline gap-2.5">
                      <span className="font-sans text-[0.65rem] tabular-nums tracking-[0.16em] text-brand">01</span>
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        The occasion
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {occasionOptions.map((occasion) => {
                        const Icon = occasion.icon
                        const selected = form.occasion === occasion.value
                        return (
                          <button
                            key={occasion.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => update('occasion', occasion.value)}
                            className={cn(
                              'group rounded-md border p-3.5 text-left transition-colors',
                              selected
                                ? 'border-ink bg-sand/60 shadow-[inset_0_0_0_1px_var(--color-ink)]'
                                : 'border-line bg-transparent hover:border-ink/40 hover:bg-sand/25',
                            )}
                          >
                            <Icon
                              className={cn(
                                'size-4',
                                selected ? 'text-brand' : 'text-muted group-hover:text-brand',
                              )}
                              strokeWidth={1.5}
                            />
                            <span className="mt-2.5 block text-[0.8rem] font-medium text-ink">
                              {occasion.value}
                            </span>
                            <span className="mt-0.5 block text-[0.65rem] leading-snug text-muted">
                              {occasion.hint}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    {errors.occasion ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {errors.occasion}
                      </p>
                    ) : null}
                  </div>

                  <div className="grid gap-4 border-t border-line/60 pt-5 sm:grid-cols-2">
                    <Field label="Event date" htmlFor="event-date" required error={errors.eventDate}>
                      <Input
                        id="event-date"
                        type="date"
                        min={eventMin}
                        max={eventMax}
                        value={form.eventDate}
                        onChange={(event) => {
                          update('eventDate', event.target.value)
                          update('pickupDate', '')
                          update('pickupSlot', '')
                        }}
                        invalid={Boolean(errors.eventDate)}
                      />
                    </Field>
                    <div>
                      <p className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Guests <span className="text-brand">*</span>
                      </p>
                      <p className="mt-1 text-[0.7rem] text-muted">An estimate is perfectly fine.</p>
                      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                        {servingOptions.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={Number(form.servings) === option.value}
                            onClick={() => chooseServings(option.value)}
                            className={cn(
                              'rounded-sm border px-2 py-2 text-center transition-colors',
                              Number(form.servings) === option.value
                                ? 'border-ink bg-ink text-canvas'
                                : 'border-line text-ink hover:border-ink/40',
                            )}
                          >
                            <span className="block text-[0.8rem] tabular-nums">{option.label}</span>
                            <span
                              className={cn(
                                'mt-0.5 block text-[0.52rem] uppercase tracking-[0.06em]',
                                Number(form.servings) === option.value ? 'text-canvas/60' : 'text-muted',
                              )}
                            >
                              {option.hint}
                            </span>
                          </button>
                        ))}
                      </div>
                      {errors.servings ? (
                        <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                          {errors.servings}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <Notice tone="info">
                    We bake in small batches and close on Mondays. If your date is inside our lead
                    time, call the studio — sometimes there’s a little room.
                  </Notice>
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-6">
                  <div>
                    <div className="mb-3 flex items-baseline gap-2.5">
                      <span className="font-sans text-[0.65rem] tabular-nums tracking-[0.16em] text-brand">02</span>
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">Size</p>
                    </div>
                    <p className="mb-2 text-[0.72rem] text-muted">
                      Suggested for {form.servings} guests. Pick another size to override.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {sizeOptions.map((size) => (
                        <OptionCard
                          key={size.value}
                          label={size.value}
                          meta={size.meta}
                          note={size.note}
                          selected={form.size === size.value}
                          onClick={() => update('size', size.value)}
                          showPrice={false}
                        />
                      ))}
                    </div>
                    {errors.size ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {errors.size}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <div className="mb-3 flex items-baseline gap-2.5">
                      <span className="font-sans text-[0.65rem] tabular-nums tracking-[0.16em] text-brand">03</span>
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">Shape</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {shapeOptions.map((shape) => (
                        <OptionCard
                          key={shape.value}
                          label={shape.value}
                          note={shape.meta}
                          selected={form.shape === shape.value}
                          onClick={() => update('shape', shape.value)}
                          showPrice={false}
                        />
                      ))}
                    </div>
                    {errors.shape ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {errors.shape}
                      </p>
                    ) : null}
                  </div>

                  <Notice tone="neutral">
                    Sizes are a starting point. Tiers, height and decoration can change the final
                    serving count — we’ll confirm it in your quotation.
                  </Notice>
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-6">
                  <div>
                    <div className="mb-3 flex items-baseline gap-2.5">
                      <span className="font-sans text-[0.65rem] tabular-nums tracking-[0.16em] text-brand">04</span>
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Flavour direction
                      </p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {flavourOptions.map((flavour) => (
                        <OptionCard
                          key={flavour.value}
                          label={flavour.value}
                          note={flavour.meta}
                          selected={form.flavour === flavour.value}
                          onClick={() => update('flavour', flavour.value)}
                          showPrice={false}
                        />
                      ))}
                    </div>
                    {errors.flavour ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {errors.flavour}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <div className="mb-3 flex items-baseline gap-2.5">
                      <span className="font-sans text-[0.65rem] tabular-nums tracking-[0.16em] text-brand">05</span>
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">Eggs</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {EGG_OPTIONS.map((option) => (
                        <OptionCard
                          key={option.value}
                          label={option.value}
                          meta={option.meta}
                          selected={form.egg === option.value}
                          onClick={() => update('egg', option.value)}
                          showPrice={false}
                        />
                      ))}
                    </div>
                  </div>

                  <Field
                    label="Allergies, dislikes or dietary needs"
                    htmlFor="dietary"
                    optional
                    hint="We take allergies seriously but our kitchen handles nuts, dairy, gluten and eggs."
                  >
                    <Textarea
                      id="dietary"
                      rows={3}
                      value={form.dietary}
                      onChange={(event) => update('dietary', event.target.value)}
                      placeholder="No walnuts, please — and one guest is dairy-free."
                    />
                  </Field>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-6">
                  <div>
                    <div className="mb-3 flex items-baseline gap-2.5">
                      <span className="font-sans text-[0.65rem] tabular-nums tracking-[0.16em] text-brand">06</span>
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        A starting mood
                      </p>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {themeOptions.map((theme) => {
                        const selected = form.theme === theme.value
                        return (
                          <button
                            key={theme.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => update('theme', theme.value)}
                            className={cn(
                              'group relative overflow-hidden rounded-md border text-left transition-[border-color,box-shadow]',
                              selected
                                ? 'border-ink shadow-[inset_0_0_0_1px_var(--color-ink)]'
                                : 'border-line hover:border-ink/40',
                            )}
                          >
                            {theme.image ? (
                              <SmartImage
                                src={theme.image}
                                alt={`${theme.value} cake inspiration`}
                                className="aspect-[4/3] w-full"
                                imgClassName="transition-transform duration-700 ease-editorial group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="aspect-[4/3] w-full bg-gradient-to-br from-sand via-line/45 to-brand/30" />
                            )}
                            <span aria-hidden="true" className="absolute inset-0 bg-ink/25" />
                            <span className="absolute inset-x-0 bottom-0 p-3.5">
                              <span className="block font-display text-lg text-white">{theme.value}</span>
                              <span className="mt-0.5 block text-[0.64rem] leading-snug text-white/75">
                                {theme.meta}
                              </span>
                            </span>
                            <span
                              className={cn(
                                'absolute right-3 top-3 flex size-5 items-center justify-center rounded-full border',
                                selected
                                  ? 'border-white bg-white text-ink'
                                  : 'border-white/60 bg-ink/20 text-transparent',
                              )}
                            >
                              <Check className="size-3" strokeWidth={3} />
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    {errors.theme ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {errors.theme}
                      </p>
                    ) : null}
                  </div>

                  <div className="border-t border-line/60 pt-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Palette <span className="text-brand">*</span>
                      </p>
                      <p className="text-[0.66rem] text-muted">Choose up to three · {form.colours.length}/3</p>
                    </div>
                    <p className="mt-1 text-[0.72rem] text-muted">
                      These guide the buttercream, florals and ribbon. We’ll fine-tune the exact shades.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {colourOptions.map((colour) => {
                        const selected = form.colours.includes(colour.name)
                        return (
                          <button
                            key={colour.name}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => toggleColour(colour.name)}
                            className={cn(
                              'inline-flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3 text-[0.7rem] transition-colors',
                              selected
                                ? 'border-ink bg-paper text-ink'
                                : 'border-line text-muted hover:border-ink/40 hover:text-ink',
                            )}
                          >
                            <span
                              className="size-5 rounded-full border border-ink/15"
                              style={{ backgroundColor: colour.hex }}
                            />
                            {colour.name}
                            {selected ? <Check className="size-3 text-brand" /> : null}
                          </button>
                        )
                      })}
                    </div>
                    {errors.colours ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {errors.colours}
                      </p>
                    ) : null}
                  </div>

                  <Notice tone="neutral">
                    Inspiration is welcome, imitation isn’t. We’ll create an original design in the
                    spirit of what you love.
                  </Notice>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
                  <div className="space-y-5">
                    <div>
                      <p className="mb-2 text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Structure
                      </p>
                      <p className="mb-2 text-[0.72rem] text-muted">
                        Suggested for {form.servings} guests. Pick another structure to override.
                      </p>
                      <div className="grid gap-2">
                        {TIERS.map((tier) => (
                          <OptionCard
                            key={tier.value}
                            label={tier.label}
                            meta={tier.meta}
                            selected={form.tiers === tier.value}
                            onClick={() => update('tiers', tier.value)}
                            showPrice={false}
                          />
                        ))}
                      </div>
                      {errors.tiers ? (
                        <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                          {errors.tiers}
                        </p>
                      ) : null}
                    </div>

                    <Field
                      label="Message on the cake"
                      htmlFor="cake-message"
                      optional
                      hint={`${form.message.length}/60 characters · hand-piped in chocolate or royal icing.`}
                      error={errors.message}
                    >
                      <Input
                        id="cake-message"
                        value={form.message}
                        maxLength={60}
                        onChange={(event) => update('message', event.target.value)}
                        placeholder="Ten years, still my favourite."
                        invalid={Boolean(errors.message)}
                      />
                    </Field>

                    <Field
                      label="Tell us the story"
                      htmlFor="cake-description"
                      optional
                      hint="Optional — the occasion, a memory, a detail you can’t stop thinking about."
                      error={errors.description}
                    >
                      <Textarea
                        id="cake-description"
                        rows={5}
                        value={form.description}
                        onChange={(event) => update('description', event.target.value)}
                        placeholder="It’s my parents’ 30th anniversary. They met over filter coffee in Khar, and I’d love the cake to feel like that — warm, a little nostalgic, with their favourite roses."
                        invalid={Boolean(errors.description)}
                      />
                    </Field>
                  </div>

                  <div>
                    <CakePreview form={form} colours={colourOptions} />
                    <p className="mt-2 text-center text-[0.62rem] leading-relaxed text-muted">
                      A rough silhouette, not the final design. The sketch comes later.
                    </p>
                  </div>
                </div>
              ) : null}

              {step === 3 ? (
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                      Inspiration photos
                    </p>
                    <p className="text-[0.64rem] tabular-nums text-muted">
                      {references.length}/{MAX_REFERENCES}
                    </p>
                  </div>
                  <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
                    Moodboards, invitations, flowers, a colour you love. JPG, PNG or WebP, up to 5 MB
                    each.
                  </p>

                  {missingReferenceNames.length ? (
                    <div className="mt-4 rounded-md border border-line/70 bg-sand/30 p-3.5">
                      <p className="text-[0.68rem] font-medium text-ink">Saved from your draft</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {missingReferenceNames.map((name) => (
                          <span
                            key={name}
                            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper py-1 pl-2.5 pr-1.5 text-[0.64rem] text-muted"
                          >
                            {name}
                            <button
                              type="button"
                              onClick={() => removeSavedReferenceName(name)}
                              aria-label={`Remove ${name}`}
                              className="text-muted hover:text-danger"
                            >
                              <X className="size-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <p className="mt-2 text-[0.62rem] text-muted/70">
                        Re-attach the files to upload them with this brief.
                      </p>
                    </div>
                  ) : null}

                  <div
                    className={cn(
                      'mt-4 rounded-md border border-dashed p-5 transition-colors',
                      dragging ? 'border-brand bg-brand/[0.04]' : 'border-line bg-sand/20',
                    )}
                    onDragOver={(event) => {
                      event.preventDefault()
                      setDragging(true)
                    }}
                    onDragLeave={(event) => {
                      event.preventDefault()
                      setDragging(false)
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      setDragging(false)
                      addFiles(event.dataTransfer.files)
                    }}
                  >
                    <div className="flex flex-col items-center text-center">
                      <span className="flex size-11 items-center justify-center rounded-full bg-paper text-brand shadow-sm">
                        <UploadCloud className="size-5" strokeWidth={1.5} />
                      </span>
                      <p className="mt-3 text-[0.8rem] text-ink">Drop images here</p>
                      <p className="mt-1 text-[0.68rem] text-muted">or</p>
                      <label
                        htmlFor="custom-references"
                        className={cn(
                          'mt-2 cursor-pointer text-[0.68rem] uppercase tracking-[0.12em] text-brand hover:text-ink',
                          references.length >= MAX_REFERENCES && 'pointer-events-none opacity-40',
                        )}
                      >
                        Choose files
                      </label>
                      <input
                        id="custom-references"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="sr-only"
                        onChange={(event) => {
                          addFiles(event.target.files)
                          event.target.value = ''
                        }}
                        disabled={references.length >= MAX_REFERENCES}
                      />
                      <p className="mt-2 text-[0.6rem] text-muted/65">
                        {preparingImages
                          ? 'Preparing your photos for upload…'
                          : 'Compressed and uploaded securely with your brief.'}
                      </p>
                    </div>
                  </div>

                  {references.length ? (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {references.map((reference, index) => (
                        <div
                          key={`${reference.name}-${index}`}
                          className="group relative overflow-hidden rounded-sm border border-line"
                        >
                          <img
                            src={reference.preview}
                            alt={reference.name}
                            className="aspect-square w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => removeReference(index)}
                            aria-label={`Remove ${reference.name}`}
                            className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full bg-ink/70 text-white backdrop-blur-sm transition-colors hover:bg-danger"
                          >
                            <X className="size-3.5" />
                          </button>
                          <p className="truncate bg-paper px-2 py-1.5 text-[0.6rem] text-muted">
                            {reference.name}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center gap-2 text-[0.66rem] text-muted/70">
                      <ImagePlus className="size-3.5" /> No references yet — this step is optional.
                    </div>
                  )}
                </div>
              ) : null}

              {step === 3 ? (
                <div className="space-y-6">
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Budget range
                      </p>
                      <p className="font-display text-xl tabular-nums text-ink">{budgetLabel}</p>
                    </div>
                    <p className="mt-1 text-[0.72rem] text-muted">
                      An honest range helps us design well. We’ll never quietly exceed it.
                    </p>

                    <div className="mt-4 space-y-4 rounded-md border border-line/70 bg-sand/20 p-4">
                      <div>
                        <div className="flex items-baseline justify-between text-[0.66rem]">
                          <label htmlFor="budget-min" className="text-muted">
                            From
                          </label>
                          <span className="tabular-nums text-ink">{rupees(form.budgetMin)}</span>
                        </div>
                        <input
                          id="budget-min"
                          type="range"
                          min="1000"
                          max="6000"
                          step="250"
                          value={form.budgetMin}
                          onChange={(event) =>
                            update(
                              'budgetMin',
                              Math.max(
                                1000,
                                Math.min(Number(event.target.value), form.budgetMax - 250),
                              ),
                            )
                          }
                          className="mt-1.5 w-full accent-brand"
                        />
                      </div>
                      <div>
                        <div className="flex items-baseline justify-between text-[0.66rem]">
                          <label htmlFor="budget-max" className="text-muted">
                            To
                          </label>
                          <span className="tabular-nums text-ink">{rupees(form.budgetMax)}</span>
                        </div>
                        <input
                          id="budget-max"
                          type="range"
                          min="1250"
                          max="6000"
                          step="250"
                          value={form.budgetMax}
                          onChange={(event) =>
                            update(
                              'budgetMax',
                              Math.min(
                                6000,
                                Math.max(Number(event.target.value), form.budgetMin + 250),
                              ),
                            )
                          }
                          className="mt-1.5 w-full accent-brand"
                        />
                      </div>
                      <p className="border-t border-line/60 pt-3 text-[0.7rem] leading-relaxed text-muted">
                        <span className="font-medium text-ink">What this usually means · </span>
                        {budgetGuidance(form.budgetMax)}
                      </p>
                    </div>
                    {errors.budget ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {errors.budget}
                      </p>
                    ) : null}
                  </div>

                  <div className="border-t border-line/60 pt-5">
                    <p className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                      Pickup <span className="text-brand">*</span>
                    </p>
                    <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
                      We’ll reserve a two-hour window at the studio. Pickup is on your event day or one
                      day before.
                    </p>

                    {!form.eventDate ? (
                      <Notice tone="warning" className="mt-3">
                        Add your event date first so we can show sensible pickup days.{' '}
                        <button
                          type="button"
                          onClick={() => goToStep(0)}
                          className="underline underline-offset-2 hover:text-ink"
                        >
                          Go back to the date
                        </button>
                      </Notice>
                    ) : pickupLoading ? (
                      <Notice tone="neutral" className="mt-3">
                        Checking the studio calendar…
                      </Notice>
                    ) : pickupError ? (
                      <Notice tone="warning" className="mt-3">
                        Pickup dates could not be loaded. {pickupError}{' '}
                        <button
                          type="button"
                          onClick={() => setPickupNonce((current) => current + 1)}
                          className="underline underline-offset-2 hover:text-ink"
                        >
                          Try again
                        </button>
                      </Notice>
                    ) : availablePickupDays.length === 0 ? (
                      <Notice tone="warning" className="mt-3">
                        No pickup window is open on your event day or the day before. Pick another
                        event date, or call the studio on{' '}
                        <a href="tel:+919822041206" className="underline underline-offset-2">
                          +91 98220 41206
                        </a>{' '}
                        and we’ll see what’s possible.
                      </Notice>
                    ) : (
                      <>
                        <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                          {availablePickupDays.map((day) => {
                            const selected = form.pickupDate === day.iso
                            return (
                              <button
                                key={day.iso}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => {
                                  update('pickupDate', day.iso)
                                  update('pickupSlot', '')
                                }}
                                className={cn(
                                  'rounded-sm border px-1 py-2 text-center transition-colors',
                                  selected
                                    ? 'border-ink bg-ink text-canvas'
                                    : 'border-line text-ink hover:border-ink/40',
                                )}
                              >
                                <span
                                  className={cn(
                                    'block text-[0.52rem] uppercase tracking-[0.08em]',
                                    selected ? 'text-canvas/60' : 'text-muted',
                                  )}
                                >
                                  {day.date.toLocaleDateString('en-IN', { weekday: 'short' })}
                                </span>
                                <span className="mt-0.5 block font-display text-lg leading-none tabular-nums">
                                  {day.date.getDate()}
                                </span>
                                <span
                                  className={cn(
                                    'mt-0.5 block text-[0.5rem] uppercase tracking-[0.06em]',
                                    selected ? 'text-canvas/60' : 'text-muted',
                                  )}
                                >
                                  {day.date.toLocaleDateString('en-IN', { month: 'short' })}
                                </span>
                                <span
                                  className={cn(
                                    'mt-0.5 block text-[0.46rem] uppercase tracking-[0.04em]',
                                    selected ? 'text-canvas/60' : 'text-brand',
                                  )}
                                >
                                  {day.iso === form.eventDate ? 'Event day' : 'Day before'}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                        {errors.pickupDate ? (
                          <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                            {errors.pickupDate}
                          </p>
                        ) : null}

                        {selectedDay ? (
                          <div className="mt-3 grid grid-cols-3 gap-1.5">
                            {selectedDay.slots.map((slot) => {
                              const disabled = slot.available === false || slot.left <= 0
                              const selected = form.pickupSlot === slot.id
                              return (
                                <button
                                  key={slot.id}
                                  type="button"
                                  disabled={disabled}
                                  aria-pressed={selected}
                                  onClick={() => update('pickupSlot', slot.id)}
                                  className={cn(
                                    'rounded-sm border px-2 py-2 text-center text-[0.65rem] transition-colors',
                                    selected
                                      ? 'border-brand bg-brand text-white'
                                      : 'border-line text-ink hover:border-ink/40',
                                    disabled && 'cursor-not-allowed border-line/60 text-muted/40 line-through',
                                  )}
                                >
                                  {slot.label}
                                  <span
                                    className={cn(
                                      'mt-0.5 block text-[0.52rem] uppercase tracking-[0.04em]',
                                      selected ? 'text-white/65' : 'text-muted/70',
                                    )}
                                  >
                                    {disabled ? 'Full' : `${slot.left} left`}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        ) : null}
                        {errors.pickupSlot ? (
                          <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                            {errors.pickupSlot}
                          </p>
                        ) : null}
                      </>
                    )}
                  </div>

                  <Field
                    label="Anything else we should know?"
                    htmlFor="custom-notes"
                    optional
                    hint="Delivery, setup, a surprise, a very particular ribbon."
                  >
                    <Textarea
                      id="custom-notes"
                      rows={3}
                      value={form.notes}
                      onChange={(event) => update('notes', event.target.value)}
                      placeholder="It’s a surprise — please don’t call the birthday girl."
                    />
                  </Field>
                </div>
              ) : null}

              {step === 4 ? (
                <div className="space-y-5">
                  {customerStatus === 'loading' ? (
                    <Notice tone="info">Opening your account…</Notice>
                  ) : customerStatus !== 'authenticated' ? (
                    <div className="rounded-md border border-line/70 bg-sand/25 p-5 sm:p-6">
                      <p className="text-[0.6rem] font-medium uppercase tracking-[0.16em] text-brand">
                        Account required
                      </p>
                      <h3 className="mt-2 font-display text-2xl text-ink">
                        Sign in to send your brief
                      </h3>
                      <p className="mt-2 text-[0.76rem] leading-relaxed text-muted">
                        Use your Google account to sign in or create your customer account. Your
                        custom cake request and quotation stay linked to it.
                      </p>
                      <GoogleSignInButton className="mt-4 max-w-sm" />
                      {errors.account ? (
                        <p role="alert" className="mt-3 text-[0.72rem] text-danger">
                          {errors.account}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                  <div className="rounded-md border border-line/70 bg-sand/25 p-4 sm:p-5">
                    <p className="text-[0.6rem] font-medium uppercase tracking-[0.16em] text-ink">
                      Your details
                    </p>
                    <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
                      We’ll use these only to review this request and share the quotation.
                    </p>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <Field label="Name" htmlFor="custom-name" required error={errors.name}>
                        <Input
                          id="custom-name"
                          value={form.name}
                          onChange={(event) => update('name', event.target.value)}
                          placeholder="Your full name"
                          autoComplete="name"
                          invalid={Boolean(errors.name)}
                        />
                      </Field>
                      <Field
                        label="Mobile"
                        htmlFor="custom-phone"
                        required
                        hint="Used to open this request and track its quotation."
                        error={errors.phone}
                      >
                        <Input
                          id="custom-phone"
                          type="tel"
                          inputMode="tel"
                          value={form.phone}
                          onChange={(event) => update('phone', event.target.value)}
                          placeholder="10-digit mobile number"
                          autoComplete="tel"
                          invalid={Boolean(errors.phone)}
                        />
                      </Field>
                      <div className="sm:col-span-2">
                        <Field
                          label="Email"
                          htmlFor="custom-email"
                          optional
                          error={errors.email}
                        >
                          <Input
                            id="custom-email"
                            type="email"
                            value={form.email}
                            onChange={(event) => update('email', event.target.value)}
                            placeholder="you@email.com"
                            autoComplete="email"
                            invalid={Boolean(errors.email)}
                          />
                        </Field>
                      </div>
                    </div>
                  </div>
                  )}

                  <div className="divide-y divide-line/50 rounded-md border border-line/70">
                    {[
                      {
                        label: 'Occasion',
                        value: form.occasion,
                        stepTo: 0,
                      },
                      {
                        label: 'Event',
                        value: form.eventDate ? formatLongDate(fromISODate(form.eventDate)) : '',
                        stepTo: 0,
                      },
                      {
                        label: 'Servings',
                        value: `${form.servings} guests`,
                        stepTo: 0,
                      },
                      {
                        label: 'Size & shape',
                        value: `${form.size} · ${form.shape}`,
                        stepTo: 1,
                      },
                      {
                        label: 'Flavour',
                        value: `${form.flavour} · ${form.egg}`,
                        stepTo: 1,
                      },
                      {
                        label: 'Theme & palette',
                        value: [form.theme, ...form.colours].filter(Boolean).join(' · '),
                        stepTo: 2,
                      },
                      {
                        label: 'Structure',
                        value: `${form.tiers === '1' ? 'Single tier' : `${form.tiers} tiers`}${
                          form.message ? ` · “${form.message}”` : ''
                        }`,
                        stepTo: 2,
                      },
                      {
                        label: 'Budget',
                        value: budgetLabel,
                        stepTo: 3,
                      },
                      {
                        label: 'Pickup',
                        value: `${pickupLabel}${
                          form.pickupSlot
                            ? ` · ${selectedDay?.slots.find((slot) => slot.id === form.pickupSlot)?.label ?? ''}`
                            : ''
                        }`,
                        stepTo: 3,
                      },
                      {
                        label: 'References',
                        value: references.length
                          ? `${references.length} image${references.length === 1 ? '' : 's'}`
                          : 'None',
                        stepTo: 3,
                      },
                    ].map((entry) => (
                      <div key={entry.label} className="flex items-start justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">
                            {entry.label}
                          </p>
                          <p className="mt-0.5 text-[0.78rem] leading-relaxed text-ink">
                            {entry.value || '—'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToStep(entry.stepTo)}
                          className="shrink-0 text-[0.6rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-md bg-sand/35 p-4">
                    <p className="text-[0.6rem] uppercase tracking-[0.14em] text-muted">The story</p>
                    <p className="mt-1.5 text-[0.78rem] leading-relaxed text-ink/80">
                      {form.description || '—'}
                    </p>
                    {form.dietary ? (
                      <p className="mt-2 text-[0.72rem] leading-relaxed text-muted">
                        <span className="font-medium text-ink">Dietary: </span>
                        {form.dietary}
                      </p>
                    ) : null}
                    {form.notes ? (
                      <p className="mt-2 text-[0.72rem] leading-relaxed text-muted">
                        <span className="font-medium text-ink">Notes: </span>
                        {form.notes}
                      </p>
                    ) : null}
                  </div>

                  <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line/70 p-3.5">
                    <input
                      type="checkbox"
                      checked={agreed}
                      onChange={(event) => {
                        setAgreed(event.target.checked)
                        if (errors.agreed) {
                          setErrors((current) => {
                            const next = { ...current }
                            delete next.agreed
                            return next
                          })
                        }
                      }}
                      className="mt-0.5 size-4 shrink-0 accent-brand"
                    />
                    <span className="text-[0.72rem] leading-relaxed text-muted">
                      I understand this is a request for a quotation, not a confirmed order. A 30%
                      advance is required only after I approve the final quotation.
                    </span>
                  </label>
                  {errors.agreed ? (
                    <p role="alert" className="text-[0.72rem] text-danger">
                      {errors.agreed}
                    </p>
                  ) : null}

                  <Notice tone="info">
                    After you send this, our cake artist reviews the brief and replies within 24
                    hours with a versioned quotation. You can request a revision before approving.
                  </Notice>

                  {submitError ? (
                    <Notice tone="warning" title="Your brief was not sent">
                      {submitError}
                    </Notice>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-5">
                <div className="flex items-center gap-3">
                  {step > 0 ? (
                    <Button variant="ghost" onClick={back} icon={ArrowLeft} normalCase>
                      Back
                    </Button>
                  ) : (
                    <button
                      type="button"
                      onClick={saveDraft}
                      className="text-[0.64rem] uppercase tracking-[0.12em] text-muted hover:text-brand sm:hidden"
                    >
                      Save draft
                    </button>
                  )}
                  <p className="hidden text-[0.62rem] text-muted/65 sm:block">
                    Saved on this device
                  </p>
                </div>

                {step < STEPS.length - 1 ? (
                  <Button onClick={next} trailingIcon={ArrowRight}>
                    Continue
                  </Button>
                ) : (
                  <Button
                    onClick={submit}
                    trailingIcon={ArrowRight}
                    loading={submitting}
                    disabled={preparingImages}
                  >
                    {preparingImages
                      ? 'Preparing photos…'
                      : customerStatus === 'authenticated'
                        ? 'Send my brief'
                        : 'Sign in to send'}
                  </Button>
                )}
              </div>
            </div>
          </section>

          <aside className="space-y-4 lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-md border border-line/70 bg-paper p-5">
              <div className="flex items-center justify-between gap-3">
                <Eyebrow>Your brief</Eyebrow>
                <span className="text-[0.6rem] tabular-nums text-muted">
                  {references.length ? `${references.length} refs` : ''}
                </span>
              </div>

              <dl className="mt-4 space-y-2.5 text-[0.72rem]">
                <SummaryItem label="Occasion" value={form.occasion} />
                <SummaryItem
                  label="Event"
                  value={form.eventDate ? formatLongDate(fromISODate(form.eventDate)) : ''}
                />
                <SummaryItem label="Guests" value={form.servings ? String(form.servings) : ''} />
                <SummaryItem label="Size" value={form.size ? `${form.size} · ${form.shape}` : ''} />
                <SummaryItem label="Flavour" value={form.flavour ? `${form.flavour} · ${form.egg}` : ''} />
                <SummaryItem label="Theme" value={form.theme} />
                <SummaryItem
                  label="Palette"
                  value={form.colours.length ? form.colours.join(', ') : ''}
                />
                <SummaryItem label="Budget" value={budgetLabel} />
                <SummaryItem label="Pickup" value={form.pickupDate ? pickupLabel : ''} />
              </dl>

              {selectedTheme?.image ? (
                <div className="mt-4 overflow-hidden rounded-sm">
                  <SmartImage
                    src={selectedTheme.image}
                    alt={selectedTheme.value}
                    className="aspect-[4/2.6] w-full"
                  />
                </div>
              ) : null}

              <div className="mt-4 border-t border-line/60 pt-4">
                <p className="text-[0.62rem] leading-relaxed text-muted">
                  {selectedFlavour
                    ? `A ${selectedFlavour.value.toLowerCase()} direction, ${form.egg.toLowerCase()}, ${form.size}.`
                    : 'Your brief updates as you choose. You can save and return at any point.'}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={saveDraft}
                  className="text-[0.62rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                >
                  Save draft
                </button>
                <button
                  type="button"
                  onClick={discardDraft}
                  className="text-[0.62rem] uppercase tracking-[0.12em] text-muted hover:text-danger"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="rounded-md bg-ink p-5 text-canvas">
              <p className="text-[0.6rem] uppercase tracking-[0.16em] text-canvas/55">How it works</p>
              <ol className="mt-3 space-y-3">
                {[
                  'Send your brief. No payment needed.',
                  'We review, sketch and send a versioned quotation within 24 hours.',
                  'Approve the quote and pay 30% to begin. Balance before pickup.',
                ].map((line, index) => (
                  <li key={line} className="flex gap-2.5 text-[0.68rem] leading-relaxed text-canvas/75">
                    <span className="text-champagne">0{index + 1}</span>
                    {line}
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-md border border-line/70 bg-sand/30 p-4">
              <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Need to talk?</p>
              <p className="mt-1.5 text-[0.7rem] leading-relaxed text-muted">
                Large installation, dietary question or a date that’s very soon? Call the studio.
              </p>
              <a
                href="tel:+919822041206"
                className="mt-2 inline-block text-[0.72rem] text-brand hover:text-ink"
              >
                +91 98220 41206
              </a>
            </div>
          </aside>
        </div>
      </Container>
    </div>
  )
}
