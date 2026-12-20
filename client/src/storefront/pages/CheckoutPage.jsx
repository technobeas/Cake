import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from '../lib/router'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Gift,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Stepper } from '../../design-system/components/forms/Stepper'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { OptionCard } from '../../design-system/components/forms/OptionCard'
import { OptionGroup } from '../../design-system/components/forms/OptionGroup'
import { Button } from '../../design-system/components/buttons/Button'
import { Badge } from '../../design-system/components/badges/Badge'
import { Notice } from '../../design-system/components/feedback/Notice'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { formatINR, formatINRPrecise } from '../../design-system/utilities/money'
import { formatDay, formatLongDate, fromISODate } from '../../design-system/utilities/dates'
import { readJSON, writeJSON, removeKey } from '../../design-system/utilities/storage'
import { brand } from '../data/brand'
import { tenantStorageKey } from '../../lib/tenant'
import { useCatalog } from '../lib/CatalogContext'
import { shopApi } from '../lib/api'
import { generateQrDataUrl } from '../lib/upi'
import { useCustomerAuth } from '../lib/CustomerAuthContext'
import { AccountRequiredCard } from '../components/GoogleSignInButton'
import { rememberOrderPhone, rememberOrderSummary } from '../lib/orderAccess'
import {
  calculateOrderTotals,
  cartSubtotal,
  isEmailValid,
  isPhoneValid,
  itemConfigSummary,
} from '../lib/pricing'
import { useCartStore } from '../store/cart'
import { cn } from '../../design-system/utilities/cn'

const DRAFT_KEY = 'atelier.checkoutDraft.v1'
const draftKey = () => tenantStorageKey(DRAFT_KEY)

const defaultForm = {
  name: '',
  phone: '',
  email: '',
  notes: '',
  fulfilment: 'pickup',
  pickupDate: '',
  pickupSlot: '',
  pincode: '',
  address1: '',
  address2: '',
  area: '',
  landmark: '',
  city: 'Pune',
  state: 'Maharashtra',
  deliveryDate: '',
  deliveryWindow: '',
  deliveryInstructions: '',
  mapLink: '',
  paymentChoice: 'advance',
}

function isGoogleMapsLink(value) {
  if (!value) return true
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    const googleHost =
      host === 'maps.app.goo.gl' || host === 'goo.gl' || /(^|\.)google\.[a-z.]+$/.test(host)
    const mapsPath =
      host === 'maps.app.goo.gl' ||
      url.pathname.startsWith('/maps') ||
      (host === 'goo.gl' && url.pathname.startsWith('/maps'))
    return url.protocol === 'https:' && googleHost && mapsPath
  } catch {
    return false
  }
}

const steps = [
  { label: 'Your details', short: 'Details' },
  { label: 'Pickup or delivery', short: 'Fulfilment' },
  { label: 'Payment', short: 'Payment' },
]

function formatNoticeHours(hours) {
  const value = Math.max(0, Number(hours) || 0)
  return `${value} hour${value === 1 ? '' : 's'}’ notice`
}

function upiIdFromUri(uri) {
  if (!uri) return ''
  try {
    return new URL(uri).searchParams.get('pa') ?? ''
  } catch {
    const match = uri.match(/[?&]pa=([^&]+)/)
    return match ? decodeURIComponent(match[1]) : ''
  }
}

function CheckoutQr({ uri }) {
  const [qrDataUrl, setQrDataUrl] = useState('')

  useEffect(() => {
    let active = true
    if (!uri) {
      setQrDataUrl('')
      return undefined
    }
    generateQrDataUrl(uri, { size: 420 })
      .then((url) => active && setQrDataUrl(url))
      .catch(() => active && setQrDataUrl(''))
    return () => {
      active = false
    }
  }, [uri])

  if (qrDataUrl) {
    return (
      <img
        src={qrDataUrl}
        alt="UPI QR code for this order"
        className="w-40 rounded-sm border border-line bg-white p-2"
      />
    )
  }
  return (
    <div className="flex size-40 items-center justify-center rounded-sm border border-dashed border-line text-center text-[0.66rem] text-muted">
      Preparing QR…
    </div>
  )
}

export function CheckoutPage() {
  useDocumentMeta(
    'Checkout — The Cake Atelier',
    'Complete your cake order with pickup or delivery, UPI advance payment and manual payment verification.',
  )

  const items = useCartStore((state) => state.items)
  const clearCart = useCartStore((state) => state.clearCart)
  const openCart = useCartStore((state) => state.openCart)
  const navigate = useNavigate()
  const { shop, getProductBySlug, getProductById } = useCatalog()
  const {
    status: customerStatus,
    customer,
    addresses,
    loyalty,
    refresh: refreshCustomer,
    api: customerApi,
  } = useCustomerAuth()
  const prefillRef = useRef(false)

  const policy = shop?.checkout ?? brand.checkout
  const [initialDraft] = useState(() => readJSON(draftKey(), null) ?? {})
  const [restoredDraft, setRestoredDraft] = useState(
    Boolean(
      initialDraft.savedAt &&
        (initialDraft.form?.name ||
          initialDraft.form?.phone ||
          Number(initialDraft.step) > 1 ||
          initialDraft.appliedCoupon),
    ),
  )
  const [form, setForm] = useState(() => ({ ...defaultForm, ...(initialDraft.form ?? {}) }))
  const [step, setStep] = useState(() => {
    const saved = Number(initialDraft.step)
    return saved >= 1 && saved <= 3 ? saved : 1
  })
  const [errors, setErrors] = useState({})
  const [appliedCoupon, setAppliedCoupon] = useState(initialDraft.appliedCoupon ?? '')
  const [couponInput, setCouponInput] = useState(initialDraft.appliedCoupon ?? '')
  const [couponMessage, setCouponMessage] = useState(null)
  const [deliveryOptions, setDeliveryOptions] = useState(null)
  const [deliveryLoading, setDeliveryLoading] = useState(false)
  const [deliveryError, setDeliveryError] = useState('')
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [pickupDays, setPickupDays] = useState([])
  const [pickupLoading, setPickupLoading] = useState(true)
  const [pickupError, setPickupError] = useState(null)
  const [pickupNonce, setPickupNonce] = useState(0)
  const [serverQuote, setServerQuote] = useState(null)
  const [quoteError, setQuoteError] = useState(null)
  const [placing, setPlacing] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [paymentIntent, setPaymentIntent] = useState(null)
  const [intentLoading, setIntentLoading] = useState(false)
  const [intentError, setIntentError] = useState('')
  const [intentNonce, setIntentNonce] = useState(0)
  const [utr, setUtr] = useState('')
  const [utrError, setUtrError] = useState('')
  const [redeemInput, setRedeemInput] = useState(
    initialDraft.redeemPoints ? String(initialDraft.redeemPoints) : '',
  )
  const [redeemPoints, setRedeemPoints] = useState(Number(initialDraft.redeemPoints) || 0)
  const [loyaltyError, setLoyaltyError] = useState('')

  function startFresh() {
    removeKey(draftKey())
    setForm({ ...defaultForm })
    setStep(1)
    setErrors({})
    setAppliedCoupon('')
    setCouponInput('')
    setCouponMessage(null)
    setRedeemInput('')
    setRedeemPoints(0)
    setLoyaltyError('')
    setRestoredDraft(false)
  }

  const subtotal = cartSubtotal(items)
  const deliveryEnabled = Boolean(shop?.checkout?.deliveryEnabled)
  const pickupEnabled = shop?.checkout?.pickupEnabled !== false
  const pickupPlace = shop?.location?.pickupLocation || 'our studio'
  const pickupNote = shop?.location?.pickupInstructions || brand.pickupNote
  const deliveryZone = deliveryOptions?.serviceable ? deliveryOptions.zone : null
  const deliveryDays = useMemo(
    () => (deliveryOptions?.serviceable ? deliveryOptions.days ?? [] : []),
    [deliveryOptions],
  )
  const checkoutItems = useMemo(
    () =>
      items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        selections: item.selections ?? {},
        message: item.message || undefined,
        notes: item.notes || undefined,
      })),
    [items],
  )
  const requestedProductIds = useMemo(
    () => [...new Set(items.map((item) => item.productId).filter(Boolean))],
    [items],
  )
  const cartPreparationHours = useMemo(
    () =>
      requestedProductIds.reduce((max, productId) => {
        const product = getProductById(productId)
        return Math.max(max, Number(product?.prepTimeHours) || 0)
      }, 0),
    [requestedProductIds, getProductById],
  )
  const policyNoticeHours = Math.max(0, Number(policy?.preparationLeadDays) || 0) * 24
  const zoneNoticeHours = Math.max(0, Number(deliveryZone?.preparationLeadDays) || 0) * 24
  const effectiveNoticeHours = Math.max(
    policyNoticeHours,
    cartPreparationHours,
    form.fulfilment === 'delivery'
      ? Math.max(zoneNoticeHours, Number(deliveryOptions?.noticeHours) || 0)
      : 0,
  )
  const quotedCoupon =
    appliedCoupon && serverQuote?.coupon?.code === appliedCoupon ? serverQuote.coupon : null

  useEffect(() => {
    if (!customer || prefillRef.current) return
    prefillRef.current = true
    const saved = addresses.find((entry) => entry.isDefault) ?? addresses[0] ?? null
    setForm((current) => ({
      ...current,
      name: current.name || customer.name || '',
      phone: current.phone || customer.phone || '',
      email: current.email || customer.email || '',
      ...(saved
        ? {
            pincode: current.pincode || saved.pincode,
            address1: current.address1 || saved.line1,
            address2: current.address2 || saved.line2 || '',
            area: current.area || saved.area,
            landmark: current.landmark || saved.landmark || '',
            city: current.city || saved.city,
            state: current.state || saved.state,
            deliveryInstructions: current.deliveryInstructions || saved.instructions || '',
          }
        : {}),
    }))
  }, [customer, addresses])

  useEffect(() => {
    if (shop && !deliveryEnabled && form.fulfilment !== 'pickup') {
      setForm((current) => ({ ...current, fulfilment: 'pickup' }))
    }
  }, [shop, deliveryEnabled, form.fulfilment])

  useEffect(() => {
    if (shop && !pickupEnabled && deliveryEnabled && form.fulfilment !== 'delivery') {
      setForm((current) => ({ ...current, fulfilment: 'delivery' }))
    }
  }, [shop, pickupEnabled, deliveryEnabled, form.fulfilment])

  useEffect(() => {
    let active = true
    setPickupLoading(true)
    setPickupError(null)
    shopApi
      .getPickupDays(10, requestedProductIds)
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
  }, [pickupNonce, requestedProductIds])

  useEffect(() => {
    if (pickupDays.length === 0) return
    if (!form.pickupDate || !pickupDays.some((day) => day.iso === form.pickupDate)) {
      setForm((current) => ({ ...current, pickupDate: pickupDays[0]?.iso ?? '', pickupSlot: '' }))
    }
  }, [form.pickupDate, pickupDays])

  useEffect(() => {
    if (items.length === 0) return
    writeJSON(draftKey(), { form, step, appliedCoupon, redeemPoints, savedAt: Date.now() })
  }, [form, step, appliedCoupon, redeemPoints, items.length])

  useEffect(() => {
    if (deliveryOptions?.serviceable && deliveryDays.length > 0) {
      if (!deliveryDays.some((day) => day.date === form.deliveryDate)) {
        setForm((current) => ({
          ...current,
          deliveryDate: deliveryDays[0].date,
          deliveryWindow: '',
        }))
      }
    } else if (form.deliveryDate || form.deliveryWindow) {
      setForm((current) => ({ ...current, deliveryDate: '', deliveryWindow: '' }))
    }
  }, [deliveryOptions, deliveryDays, form.deliveryDate, form.deliveryWindow])

  useEffect(() => {
    if (items.length === 0) {
      setServerQuote(null)
      return undefined
    }

    let active = true
    setQuoteError(null)
    customerApi
      .calculateCheckout({
        items: checkoutItems,
        couponCode: appliedCoupon || undefined,
        fulfilment: form.fulfilment === 'delivery' ? 'DELIVERY' : 'PICKUP',
        pincode:
          form.fulfilment === 'delivery' && deliveryOptions?.serviceable
            ? form.pincode
            : undefined,
        redeemPoints,
      })
      .then((quote) => {
        if (!active) return
        setServerQuote(quote)
        setLoyaltyError('')
      })
      .catch((error) => {
        if (active) {
          setServerQuote(null)
          setQuoteError(error?.message || 'Your bag could not be priced.')
          if (redeemPoints > 0) setLoyaltyError(error?.message || 'Those points could not be applied.')
        }
      })

    return () => {
      active = false
    }
  }, [
    checkoutItems,
    appliedCoupon,
    form.fulfilment,
    form.pincode,
    deliveryOptions,
    redeemPoints,
    customerApi,
    loyalty?.config?.enabled,
    loyalty?.config?.redemptionPointValuePaise,
    loyalty?.config?.minRedeemPoints,
    loyalty?.config?.maxRedeemPointsPerOrder,
    loyalty?.balance,
  ])

  // Payment happens before the order is sent: prepare the exact UPI amount and
  // reference for the current quote, then submit the UTR with the order.
  useEffect(() => {
    if (step !== 3 || items.length === 0 || customerStatus !== 'authenticated') return undefined
    if (appliedCoupon && !quotedCoupon && !quoteError) return undefined
    let active = true
    setIntentLoading(true)
    setIntentError('')
    setPaymentIntent(null)
    customerApi
      .createPaymentIntent({
        items: checkoutItems,
        couponCode: quotedCoupon?.code || undefined,
        redeemPoints,
        fulfilment: form.fulfilment === 'delivery' ? 'DELIVERY' : 'PICKUP',
        pincode:
          form.fulfilment === 'delivery' && deliveryOptions?.serviceable
            ? form.pincode
            : undefined,
        paymentChoice: form.paymentChoice === 'full' ? 'FULL' : 'ADVANCE',
      })
      .then((intent) => {
        if (!active) return
        setPaymentIntent(intent)
        setUtrError('')
      })
      .catch((error) => {
        if (!active) return
        setPaymentIntent(null)
        setIntentError(error?.message || 'Payment details could not be prepared.')
      })
      .finally(() => {
        if (active) setIntentLoading(false)
      })
    return () => {
      active = false
    }
  }, [
    step,
    intentNonce,
    items.length,
    checkoutItems,
    appliedCoupon,
    quotedCoupon?.code,
    quoteError,
    redeemPoints,
    form.fulfilment,
    form.pincode,
    form.paymentChoice,
    deliveryOptions,
    customerApi,
    customerStatus,
  ])

  useEffect(() => {
    setUtr('')
    setUtrError('')
  }, [paymentIntent?.reference])

  // The server owns coupon rules. Local state only tracks which code is being
  // tried; the priced quote decides whether it applies and for how much.
  useEffect(() => {
    if (!appliedCoupon || !quoteError) return
    setCouponMessage({ tone: 'error', text: quoteError })
    setAppliedCoupon('')
  }, [appliedCoupon, quoteError])

  const couponResult = appliedCoupon
    ? quotedCoupon
      ? {
          ok: true,
          coupon: quotedCoupon,
          discount: quotedCoupon.amountPaise,
          message: `${quotedCoupon.label} applied — you saved ${formatINR(quotedCoupon.amountPaise)}.`,
        }
      : quoteError
        ? { ok: false, discount: 0, message: quoteError }
        : { ok: false, pending: true, discount: 0, message: '' }
    : null
  const discount = quotedCoupon?.amountPaise ?? 0

  const zone = deliveryZone
  const merchandise = Math.max(0, subtotal - discount)
  const estimatedDeliveryFee =
    form.fulfilment === 'delivery' && zone
      ? zone.freeAbovePaise != null && merchandise >= zone.freeAbovePaise
        ? 0
        : zone.feePaise
      : 0

  const localTotals = calculateOrderTotals({
    items,
    discount,
    deliveryFee: estimatedDeliveryFee,
    paymentChoice: form.paymentChoice,
    policy,
  })

  const totals = useMemo(() => {
    if (!serverQuote) return localTotals
    const total = serverQuote.totals.totalPaise
    const advance = serverQuote.totals.advancePaise
    const payableNow = form.paymentChoice === 'full' ? total : advance
    return {
      subtotal: serverQuote.totals.subtotalPaise,
      discount: serverQuote.totals.discountPaise,
      deliveryFee: serverQuote.totals.deliveryFeePaise ?? 0,
      loyaltyDiscount: serverQuote.totals.loyaltyDiscountPaise ?? 0,
      total,
      advance,
      payableNow,
      balance: Math.max(0, total - payableNow),
    }
  }, [serverQuote, localTotals, form.paymentChoice])

  const payableNow = paymentIntent?.amountPaise ?? totals.payableNow

  // A complete PIN is checked automatically; the button stays for retrying or
  // re-checking after a network failure. This removes the dead-end where a
  // valid six-digit code still showed “enter a valid PIN” because the check had
  // never been submitted.
  useEffect(() => {
    if (form.fulfilment !== 'delivery') return undefined
    const pincode = form.pincode.replace(/\D/g, '').slice(0, 6)
    if (pincode.length !== 6) return undefined
    const timer = window.setTimeout(() => {
      handleDeliveryCheck(pincode)
    }, 320)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.fulfilment, form.pincode, requestedProductIds])

  const selectedDay = pickupDays.find((day) => day.iso === form.pickupDate) ?? null
  const selectedSlot = selectedDay?.slots.find((slot) => slot.id === form.pickupSlot) ?? null
  const selectedDeliveryDay =
    deliveryDays.find((day) => day.date === form.deliveryDate) ?? null
  const selectedDeliveryWindow =
    selectedDeliveryDay?.slots.find((slot) => slot.id === form.deliveryWindow) ?? null

  if (items.length === 0) {
    return (
      <div>
        <PageHeader eyebrow="Checkout" title="Your bag is empty" />
        <Container className="py-10">
          <EmptyState
            icon={ShoppingBag}
            title="There’s nothing to check out yet."
            description="Explore the collection and add a cake to your bag — we’ll keep it here while you browse."
            action={<Button to="/shop">Explore the collection</Button>}
          />
        </Container>
      </div>
    )
  }

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: undefined }))
    }
  }

  function reportErrors(next) {
    const first = Object.values(next).find(Boolean)
    if (first) {
      toast.error(first, { description: 'Some details need another look.' })
    }
    return Object.keys(next).length === 0
  }

  function validateStepOne() {
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Please tell us your name.'
    if (!isPhoneValid(form.phone)) next.phone = 'Enter a valid 10-digit Indian mobile number.'
    if (form.email.trim() && !isEmailValid(form.email)) {
      next.email = 'Enter a valid email address, or leave this blank.'
    }
    setErrors(next)
    return reportErrors(next)
  }

  function validateStepTwo() {
    const next = {}
    if (form.fulfilment === 'pickup') {
      const day = pickupDays.find((entry) => entry.iso === form.pickupDate)
      if (!day) next.pickupDate = 'Choose a pickup date.'
      const slot = day?.slots.find((entry) => entry.id === form.pickupSlot)
      if (!slot) next.pickupSlot = 'Choose a pickup window.'
      else if (slot.left <= 0) next.pickupSlot = 'That window has filled. Please choose another.'
    } else {
      if (!deliveryEnabled) {
        next.fulfilment = 'Local delivery is not available right now. Please choose pickup.'
      } else if (!deliveryZone) {
        next.pincode = 'Check a serviceable PIN code before continuing.'
      } else if (merchandise < deliveryZone.minOrderPaise) {
        next.pincode = `Delivery to ${deliveryZone.area} starts at ${formatINR(
          deliveryZone.minOrderPaise,
        )}.`
      }
      if (deliveryDays.length === 0) {
        next.deliveryDate = 'Delivery dates are not open yet. Please contact the studio.'
      } else {
        if (!selectedDeliveryDay) next.deliveryDate = 'Choose a delivery date.'
        if (!selectedDeliveryWindow) next.deliveryWindow = 'Choose a delivery window.'
      }
      if (form.address1.trim().length < 5) {
        next.address1 = 'Enter your house or flat number and street.'
      }
      if (!form.area.trim()) next.area = 'Enter your area or locality.'
      if (!form.city.trim()) next.city = 'Enter your city.'
      if (!form.state.trim()) next.state = 'Enter your state.'
      if (form.mapLink.trim() && !isGoogleMapsLink(form.mapLink.trim())) {
        next.mapLink = 'Paste a Google Maps share link, for example https://maps.app.goo.gl/…'
      }
    }
    setErrors(next)
    return reportErrors(next)
  }

  function validateStepThree() {
    const next = {}
    if (!termsAccepted) {
      next.terms = 'Please accept the terms and refund policy to place the order.'
    }
    if (!paymentIntent) {
      next.payment =
        intentError || 'Payment details are still loading. Wait a moment and try again.'
    } else if (!/^[A-Z0-9]{8,30}$/.test(utr.trim().toUpperCase())) {
      next.utr = 'Enter the 8–30 character UPI reference / UTR from your payment app.'
    }
    setErrors(next)
    setUtrError(next.utr || '')
    return reportErrors(next)
  }

  function goForward() {
    if (step === 1 && validateStepOne()) {
      setStep(2)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else if (step === 2 && validateStepTwo()) {
      setStep(3)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  function goBack() {
    setErrors({})
    setStep((current) => Math.max(1, current - 1))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleDeliveryCheck(pincodeOverride) {
    const pincode = String(pincodeOverride ?? form.pincode ?? '')
      .replace(/\D/g, '')
      .slice(0, 6)
    if (!/^\d{6}$/.test(pincode)) {
      setDeliveryError('Enter a valid 6-digit PIN code.')
      setDeliveryOptions(null)
      return
    }

    setDeliveryLoading(true)
    setDeliveryError('')
    setErrors((current) => ({ ...current, pincode: undefined }))
    try {
      const result = await shopApi.getDeliveryOptions(pincode, 10, requestedProductIds)
      setDeliveryOptions(result)
      if (result.serviceable) {
        setErrors((current) => ({ ...current, pincode: undefined }))
      }
    } catch (error) {
      setDeliveryOptions(null)
      setDeliveryError(error?.message || 'We could not check that PIN code.')
    } finally {
      setDeliveryLoading(false)
    }
  }

  function applyCoupon(event) {
    event.preventDefault()
    const code = couponInput.trim().toUpperCase()
    if (!code) {
      setCouponMessage({ tone: 'error', text: 'Enter a coupon code.' })
      return
    }
    setCouponMessage(null)
    setAppliedCoupon(code)
    setCouponInput(code)
  }

  function removeCoupon() {
    setAppliedCoupon('')
    setCouponInput('')
    setCouponMessage(null)
  }

  async function placeOrder() {
    if (customerStatus !== 'authenticated') {
      setSubmitError('Sign in with Google to place your order.')
      return
    }
    if (!validateStepOne()) {
      setStep(1)
      return
    }
    if (!validateStepTwo()) {
      setStep(2)
      return
    }
    if (!validateStepThree()) {
      return
    }

    setSubmitError('')
    setPlacing(true)
    const phone = form.phone.replace(/\D/g, '')

    try {
      const common = {
        items: checkoutItems,
        couponCode: quotedCoupon?.code || undefined,
        redeemPoints,
        fulfilment: form.fulfilment === 'delivery' ? 'DELIVERY' : 'PICKUP',
        customer: {
          name: form.name.trim(),
          phone,
          email: form.email.trim() || undefined,
        },
        paymentChoice: form.paymentChoice === 'full' ? 'FULL' : 'ADVANCE',
        paymentReference: paymentIntent?.reference,
        utr: utr.trim().toUpperCase(),
        expectedAmountPaise: paymentIntent?.amountPaise,
        notes: form.notes.trim() || undefined,
      }
      const result = await customerApi.placeOrder(
        form.fulfilment === 'delivery'
          ? {
              ...common,
              delivery: {
                date: form.deliveryDate,
                windowId: form.deliveryWindow,
                address: {
                  line1: form.address1.trim(),
                  line2: form.address2.trim() || undefined,
                  area: form.area.trim(),
                  landmark: form.landmark.trim() || undefined,
                  city: form.city.trim(),
                  state: form.state.trim(),
                  pincode: form.pincode,
                  mapUrl: form.mapLink.trim() || undefined,
                  instructions: form.deliveryInstructions.trim() || undefined,
                },
              },
            }
          : {
              ...common,
              pickup: {
                date: form.pickupDate,
                windowId: form.pickupSlot,
                instructions: form.notes.trim() || undefined,
              },
            },
      )

      rememberOrderPhone(result.order.code, phone)
      rememberOrderSummary({
        code: result.order.code,
        phone,
        status: result.order.status,
        paymentStatus: result.order.paymentStatus,
        createdAt: result.order.placedAt,
        total: result.order.totals?.totalPaise ?? result.payment?.amountPaise ?? 0,
        paidAmount: result.order.totals?.paidPaise ?? 0,
        items: (result.order.items ?? []).map((item) => ({ name: item.name })),
      })
      clearCart()
      removeKey(draftKey())
      refreshCustomer()
      toast.success('Order placed', {
        description: `Order ${result.order.code} is in. We will verify your UPI reference before confirming it.`,
      })
      navigate(`/order/${result.order.code}`, {
        state: { justPlaced: true, phone, payment: result.payment },
      })
    } catch (error) {
      if (error.code?.startsWith('PICKUP_')) {
        setStep(2)
        setPickupNonce((current) => current + 1)
      }
      if (error.code?.startsWith('DELIVERY_')) {
        setStep(2)
        setDeliveryError(error.message || 'That delivery option is unavailable.')
        if (['DELIVERY_UNAVAILABLE', 'DELIVERY_PINCODE_INVALID'].includes(error.code)) {
          setDeliveryOptions(null)
        }
        if (error.code === 'DELIVERY_WINDOW_NOT_FOUND') {
          await handleDeliveryCheck()
        }
      }
      if (error.code?.startsWith('COUPON')) {
        setCouponMessage({ tone: 'error', text: error.message })
      }
      if (error.code?.startsWith('LOYALTY_')) {
        setLoyaltyError(error.message)
        setRedeemPoints(0)
      }
      if (['PAYMENT_AMOUNT_CHANGED', 'PAYMENT_REFERENCE_INVALID'].includes(error.code)) {
        setIntentNonce((current) => current + 1)
      }
      if (error.code === 'UTR_ALREADY_USED') setUtrError(error.message)
      setSubmitError(error?.message || 'The order could not be placed. Please try again.')
      toast.error('Order not placed', {
        description: error?.message || 'Please review your details and try again.',
      })
    } finally {
      setPlacing(false)
    }
  }

  const activeCouponText = couponResult
    ? couponResult.ok
      ? `− ${formatINR(couponResult.discount)}`
      : 'No longer valid'
    : null

  return (
    <div>
      <PageHeader
        eyebrow="Checkout"
        title="A few details, then it’s ours."
        description={`Complete your order in three short steps. Cakes are made to order for pickup from ${pickupPlace}${deliveryEnabled ? ' or delivery to selected PIN codes' : ''}.`}
      />

      <Container className="py-8 sm:py-10">
        <div className="mb-8 max-w-3xl">
          <Stepper steps={steps} current={step - 1} onStepClick={(index) => setStep(index + 1)} />
          <p className="mt-3 hidden text-[0.66rem] text-muted/75 sm:block">
            Progress is saved on this device. No order exists until you place it at the final step.
          </p>
          {restoredDraft ? (
            <Notice tone="info" className="mt-4">
              <span>
                We restored the details you entered{' '}
                {initialDraft.savedAt
                  ? `on ${new Date(initialDraft.savedAt).toLocaleString('en-IN')}`
                  : 'last time'}
                . Your bag is unchanged.
              </span>{' '}
              <button
                type="button"
                className="underline underline-offset-4"
                onClick={startFresh}
              >
                Start fresh
              </button>
            </Notice>
          ) : null}
        </div>

        {customerStatus === 'loading' ? (
          <div className="mx-auto mt-4 flex max-w-xl items-center justify-center rounded-md border border-line/70 bg-paper p-8 text-[0.75rem] text-muted">
            Opening your account…
          </div>
        ) : customerStatus !== 'authenticated' ? (
          <AccountRequiredCard
            title="Sign in to place your order"
            description="Create your account or sign in with Google so we can keep your order, updates and loyalty points in one place."
          >
            <p className="mt-4 rounded-md bg-sand/35 p-3 text-[0.7rem] leading-relaxed text-muted">
              Your bag is saved. Sign in and continue to checkout.
            </p>
          </AccountRequiredCard>
        ) : (
        <div className="grid min-w-0 gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-12">
          <div className="min-w-0">
            {step === 1 ? (
              <section aria-labelledby="step-details">
                <h2 id="step-details" className="font-display text-2xl text-ink">
                  01 · Your details
                </h2>
                <p className="mt-1 text-[0.8rem] text-muted">
                  So we know who the cake is for — and how to reach you if we need to.
                </p>

                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <Field
                    label="Full name"
                    htmlFor="checkout-name"
                    required
                    error={errors.name}
                    errorId="checkout-name-error"
                  >
                    <Input
                      id="checkout-name"
                      value={form.name}
                      onChange={(event) => updateField('name', event.target.value)}
                      autoComplete="name"
                      placeholder="Your full name"
                      invalid={Boolean(errors.name)}
                      aria-describedby={errors.name ? 'checkout-name-error' : undefined}
                    />
                  </Field>

                  <Field
                    label="Mobile number"
                    htmlFor="checkout-phone"
                    required
                    hint="We’ll only call about this order."
                    error={errors.phone}
                    errorId="checkout-phone-error"
                  >
                    <Input
                      id="checkout-phone"
                      type="tel"
                      inputMode="tel"
                      value={form.phone}
                      onChange={(event) => updateField('phone', event.target.value)}
                      autoComplete="tel"
                      placeholder="10-digit mobile number"
                      invalid={Boolean(errors.phone)}
                      aria-describedby={errors.phone ? 'checkout-phone-error' : undefined}
                    />
                  </Field>

                  <Field
                    label="Email"
                    htmlFor="checkout-email"
                    optional
                    error={errors.email}
                    errorId="checkout-email-error"
                  >
                    <Input
                      id="checkout-email"
                      type="email"
                      value={form.email}
                      onChange={(event) => updateField('email', event.target.value)}
                      autoComplete="email"
                      placeholder="you@email.com"
                      invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? 'checkout-email-error' : undefined}
                    />
                  </Field>

                  <Field
                    label="Notes for the studio"
                    htmlFor="checkout-notes"
                    optional
                    hint="Allergies, message adjustments, pickup help."
                  >
                    <Textarea
                      id="checkout-notes"
                      rows={3}
                      maxLength={300}
                      value={form.notes}
                      onChange={(event) => updateField('notes', event.target.value)}
                      placeholder="Anything we should know?"
                    />
                  </Field>
                </div>
              </section>
            ) : null}

            {step === 2 ? (
              <section aria-labelledby="step-fulfilment">
                <h2 id="step-fulfilment" className="font-display text-2xl text-ink">
                  02 · Pickup or delivery
                </h2>
                <p className="mt-1 text-[0.8rem] text-muted">
                  {pickupEnabled
                    ? `Collect from ${pickupPlace}${deliveryEnabled ? ', or check whether we deliver to your PIN code. Delivery charges and minimum orders are confirmed before payment.' : '. Delivery is not offered right now.'}`
                    : 'Your cake is delivered to a serviceable PIN code. Delivery charges and minimum orders are confirmed before payment.'}
                </p>

                <div className="mt-6">
                  <OptionGroup
                    legend="How would you like your cake?"
                    gridClassName="grid-cols-1 sm:grid-cols-2"
                    className="border-t-0 pt-0"
                    error={errors.fulfilment}
                  >
                    <OptionCard
                      label="Studio pickup"
                      meta={
                        pickupEnabled
                          ? `${pickupPlace} · no charge`
                          : 'Not available right now'
                      }
                      note={
                        pickupEnabled
                          ? pickupNote
                          : 'This bakery is only offering delivery at the moment.'
                      }
                      selected={form.fulfilment === 'pickup'}
                      disabled={!pickupEnabled}
                      onClick={() => {
                        updateField('fulfilment', 'pickup')
                        updateField('paymentChoice', form.paymentChoice)
                      }}
                      showPrice={false}
                    />
                    <OptionCard
                      label="Local delivery"
                      meta={deliveryEnabled ? 'Selected Pune PIN codes' : 'Not available right now'}
                      note={
                        deliveryEnabled
                          ? 'Enter your PIN code to see the delivery fee, minimum order and date options.'
                          : 'The studio has not opened any delivery zones yet. Choose pickup for now.'
                      }
                      selected={form.fulfilment === 'delivery'}
                      disabled={!deliveryEnabled}
                      onClick={() => updateField('fulfilment', 'delivery')}
                      showPrice={false}
                    />
                  </OptionGroup>
                </div>

                {form.fulfilment === 'pickup' ? (
                  <div className="mt-7">
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Choose a pickup date
                      </h3>
                      <p className="text-[0.65rem] text-muted">
                        {formatNoticeHours(effectiveNoticeHours)}
                      </p>
                    </div>

                    {pickupLoading ? (
                      <p className="mt-3 text-[0.75rem] text-muted">Loading pickup availability…</p>
                    ) : null}
                    {pickupError ? (
                      <Notice tone="warning" className="mt-3">
                        {pickupError}{' '}
                        <button
                          type="button"
                          className="underline underline-offset-4"
                          onClick={() => setPickupNonce((current) => current + 1)}
                        >
                          Try again
                        </button>
                      </Notice>
                    ) : null}
                    {!pickupLoading && !pickupError && pickupDays.length === 0 ? (
                      <Notice tone="warning" className="mt-3">
                        No pickup dates are open right now. Please check back shortly.
                      </Notice>
                    ) : null}

                    <div className="no-scrollbar mt-3 flex w-full max-w-full gap-2 overflow-x-auto pb-2">
                      {pickupDays.map((day) => {
                        const availableSlots = day.slots.filter((slot) => slot.left > 0).length
                        const selected = form.pickupDate === day.iso
                        return (
                          <button
                            key={day.iso}
                            type="button"
                            onClick={() => {
                              updateField('pickupDate', day.iso)
                              updateField('pickupSlot', '')
                            }}
                            aria-pressed={selected}
                            className={cn(
                              'min-w-[6.6rem] shrink-0 rounded-md border px-3 py-3 text-left transition-colors',
                              selected
                                ? 'border-ink bg-paper shadow-[inset_0_0_0_1px_var(--color-ink)]'
                                : 'border-line hover:border-ink/40',
                            )}
                          >
                            <span className="block text-[0.68rem] text-muted">{formatDay(day.date)}</span>
                            <span className="mt-1 block text-[0.72rem] font-medium text-ink">
                              {availableSlots > 0 ? `${availableSlots} slots` : 'Full'}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                    {errors.pickupDate ? (
                      <p role="alert" className="mt-1 text-[0.75rem] text-danger">
                        {errors.pickupDate}
                      </p>
                    ) : null}

                    <div className="mt-5 min-w-0">
                      <h3 className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Choose a pickup window
                      </h3>
                      <div className="mt-2.5 grid min-w-0 gap-2 sm:grid-cols-3">
                        {(selectedDay?.slots ?? []).map((slot) => (
                          <button
                            key={slot.id}
                            type="button"
                            disabled={slot.left <= 0}
                            onClick={() => updateField('pickupSlot', slot.id)}
                            aria-pressed={form.pickupSlot === slot.id}
                            className={cn(
                              'rounded-md border px-3 py-3 text-left transition-colors',
                              form.pickupSlot === slot.id
                                ? 'border-ink bg-paper shadow-[inset_0_0_0_1px_var(--color-ink)]'
                                : 'border-line hover:border-ink/40',
                              slot.left <= 0 && 'cursor-not-allowed opacity-45 hover:border-line',
                            )}
                          >
                            <span className="block text-[0.8rem] font-medium text-ink">{slot.label}</span>
                            <span className="mt-1 block text-[0.64rem] text-muted">
                              {slot.left > 0 ? `${slot.left} left` : 'Fully booked'}
                            </span>
                          </button>
                        ))}
                      </div>
                      {errors.pickupSlot ? (
                        <p role="alert" className="mt-2 text-[0.75rem] text-danger">
                          {errors.pickupSlot}
                        </p>
                      ) : null}
                    </div>

                    <p className="mt-4 text-[0.68rem] leading-relaxed text-muted">
                      Your slot is held for {shop?.checkout?.pickupHoldMinutes ?? 30} minutes after you
                      place the order, and while the studio reviews your payment proof. If it expires,
                      the slot is released so another customer can book it.
                    </p>

                    <Notice tone="neutral" className="mt-5">
                      {pickupNote} Selected date:{' '}
                      <span className="font-medium text-ink">
                        {selectedDay ? formatLongDate(selectedDay.date) : '—'}
                        {selectedSlot ? ` · ${selectedSlot.label}` : ''}
                      </span>
                    </Notice>
                  </div>
                ) : (
                  <div className="mt-7">
                    <h3 className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                      Check your delivery PIN code
                    </h3>
                    <div className="mt-2.5 flex max-w-md items-start gap-2">
                      <div className="flex-1">
                        <Field
                          label="PIN code"
                          htmlFor="checkout-pincode"
                          required
                          error={errors.pincode}
                          errorId="checkout-pincode-error"
                        >
                          <Input
                            id="checkout-pincode"
                            inputMode="numeric"
                            maxLength={6}
                            value={form.pincode}
                            onChange={(event) => {
                              updateField('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))
                              setDeliveryOptions(null)
                              setDeliveryError('')
                              updateField('deliveryDate', '')
                              updateField('deliveryWindow', '')
                            }}
                            placeholder="411001"
                            invalid={Boolean(errors.pincode)}
                            aria-describedby={errors.pincode ? 'checkout-pincode-error' : undefined}
                          />
                        </Field>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleDeliveryCheck()}
                        disabled={deliveryLoading}
                        className="mt-[1.65rem] shrink-0"
                      >
                        {deliveryLoading ? 'Checking…' : 'Check'}
                      </Button>
                    </div>

                    {deliveryError ? (
                      <Notice tone="warning" className="mt-4">
                        {deliveryError}
                      </Notice>
                    ) : null}

                    {deliveryOptions && !deliveryOptions.serviceable ? (
                      <Notice tone="warning" className="mt-4">
                        {deliveryOptions.message}
                      </Notice>
                    ) : null}

                    {deliveryZone ? (
                      <Notice
                        tone={
                          serverQuote?.delivery?.meetsMinimum === false ? 'warning' : 'success'
                        }
                        className="mt-4"
                      >
                        <span className="font-medium text-ink">{deliveryOptions.message}</span>{' '}
                        Delivery fee {formatINR(totals.deliveryFee)} · minimum order{' '}
                        {formatINR(deliveryZone.minOrderPaise)}
                        {deliveryZone.freeAbovePaise != null
                          ? ` · complimentary above ${formatINR(deliveryZone.freeAbovePaise)}`
                          : ''}
                        . Estimated arrival: {deliveryZone.etaLabel}.
                      </Notice>
                    ) : null}

                    {deliveryZone && serverQuote?.delivery?.meetsMinimum === false ? (
                      <Notice tone="warning" className="mt-3">
                        Add {formatINR(deliveryZone.minOrderPaise - merchandise)} more to unlock
                        delivery to {deliveryZone.area}, or switch to studio pickup.
                      </Notice>
                    ) : null}

                    {deliveryZone && deliveryDays.length === 0 ? (
                      <Notice tone="warning" className="mt-4">
                        Delivery dates are not open for this zone yet. Please contact the studio or
                        choose pickup.
                      </Notice>
                    ) : null}

                    {deliveryZone && deliveryDays.length > 0 ? (
                      <div className="mt-6">
                        <div className="flex items-baseline justify-between gap-4">
                          <h3 className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                            Choose a delivery date
                          </h3>
                          <p className="text-[0.65rem] text-muted">
                            {formatNoticeHours(effectiveNoticeHours)}
                          </p>
                        </div>

                        <div className="no-scrollbar mt-3 flex w-full max-w-full gap-2 overflow-x-auto pb-2">
                          {deliveryDays.map((day) => {
                            const selected = form.deliveryDate === day.date
                            return (
                              <button
                                key={day.date}
                                type="button"
                                onClick={() => {
                                  updateField('deliveryDate', day.date)
                                  updateField('deliveryWindow', '')
                                }}
                                aria-pressed={selected}
                                className={cn(
                                  'min-w-[6.6rem] shrink-0 rounded-md border px-3 py-3 text-left transition-colors',
                                  selected
                                    ? 'border-ink bg-paper shadow-[inset_0_0_0_1px_var(--color-ink)]'
                                    : 'border-line hover:border-ink/40',
                                )}
                              >
                                <span className="block text-[0.68rem] text-muted">
                                  {formatDay(fromISODate(day.date))}
                                </span>
                                <span className="mt-1 block text-[0.72rem] font-medium text-ink">
                                  {day.slots.length} {day.slots.length === 1 ? 'window' : 'windows'}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                        {errors.deliveryDate ? (
                          <p role="alert" className="mt-1 text-[0.75rem] text-danger">
                            {errors.deliveryDate}
                          </p>
                        ) : null}

                        <div className="mt-5">
                          <h3 className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                            Choose a delivery window
                          </h3>
                          <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                            {(selectedDeliveryDay?.slots ?? []).map((slot) => (
                              <button
                                key={slot.id}
                                type="button"
                                onClick={() => updateField('deliveryWindow', slot.id)}
                                aria-pressed={form.deliveryWindow === slot.id}
                                className={cn(
                                  'rounded-md border px-3 py-3 text-left transition-colors',
                                  form.deliveryWindow === slot.id
                                    ? 'border-ink bg-paper shadow-[inset_0_0_0_1px_var(--color-ink)]'
                                    : 'border-line hover:border-ink/40',
                                )}
                              >
                                <span className="block text-[0.8rem] font-medium text-ink">
                                  {slot.label}
                                </span>
                                <span className="mt-1 block text-[0.64rem] text-muted">
                                  {deliveryZone.etaLabel} from dispatch
                                </span>
                              </button>
                            ))}
                          </div>
                          {errors.deliveryWindow ? (
                            <p role="alert" className="mt-2 text-[0.75rem] text-danger">
                              {errors.deliveryWindow}
                            </p>
                          ) : null}
                        </div>

                        <Notice tone="neutral" className="mt-5">
                          Selected delivery:{' '}
                          <span className="font-medium text-ink">
                            {selectedDeliveryDay
                              ? formatLongDate(fromISODate(selectedDeliveryDay.date))
                              : '—'}
                            {selectedDeliveryWindow ? ` · ${selectedDeliveryWindow.label}` : ''}
                          </span>
                        </Notice>
                      </div>
                    ) : null}

                    {zone && customerStatus === 'authenticated' && addresses.length > 0 ? (
                      <div className="mt-6 rounded-md border border-line/70 bg-sand/25 p-4">
                        <p className="text-[0.64rem] font-medium uppercase tracking-[0.14em] text-ink">
                          Use a saved address
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {addresses.map((saved) => (
                            <button
                              key={saved.id}
                              type="button"
                              onClick={() => {
                                setForm((current) => ({
                                  ...current,
                                  pincode: saved.pincode,
                                  address1: saved.line1,
                                  address2: saved.line2 || '',
                                  area: saved.area,
                                  landmark: saved.landmark || '',
                                  city: saved.city,
                                  state: saved.state,
                                  deliveryInstructions: saved.instructions || '',
                                }))
                                setDeliveryOptions(null)
                                handleDeliveryCheck(saved.pincode)
                              }}
                              className="rounded-sm border border-line bg-paper px-3 py-2 text-left text-[0.7rem] text-ink transition-colors hover:border-ink"
                            >
                              <span className="font-medium">{saved.label}</span>
                              <span className="block text-[0.64rem] text-muted">
                                {saved.line1}, {saved.pincode}
                                {saved.isDefault ? ' · Default' : ''}
                              </span>
                            </button>
                          ))}
                        </div>
                        <p className="mt-2 text-[0.64rem] text-muted">
                          Choosing an address checks its PIN code and fills the delivery form.
                        </p>
                      </div>
                    ) : null}

                    {zone ? (
                      <div className="mt-6 grid gap-5 sm:grid-cols-2">
                        <Field
                          label="House / flat & street"
                          htmlFor="checkout-address1"
                          required
                          className="sm:col-span-2"
                          error={errors.address1}
                          errorId="checkout-address1-error"
                        >
                          <Input
                            id="checkout-address1"
                            value={form.address1}
                            onChange={(event) => updateField('address1', event.target.value)}
                            autoComplete="address-line1"
                            placeholder="Flat 4, Rose Court, Lane 6"
                            invalid={Boolean(errors.address1)}
                            aria-describedby={errors.address1 ? 'checkout-address1-error' : undefined}
                          />
                        </Field>

                        <Field label="Apartment / building" htmlFor="checkout-address2" optional>
                          <Input
                            id="checkout-address2"
                            value={form.address2}
                            onChange={(event) => updateField('address2', event.target.value)}
                            autoComplete="address-line2"
                            placeholder="Optional"
                          />
                        </Field>

                        <Field
                          label="Area / locality"
                          htmlFor="checkout-area"
                          required
                          error={errors.area}
                          errorId="checkout-area-error"
                        >
                          <Input
                            id="checkout-area"
                            value={form.area}
                            onChange={(event) => updateField('area', event.target.value)}
                            autoComplete="address-level2"
                            placeholder="Koregaon Park"
                            invalid={Boolean(errors.area)}
                            aria-describedby={errors.area ? 'checkout-area-error' : undefined}
                          />
                        </Field>

                        <Field label="Landmark" htmlFor="checkout-landmark" optional>
                          <Input
                            id="checkout-landmark"
                            value={form.landmark}
                            onChange={(event) => updateField('landmark', event.target.value)}
                            placeholder="Near the bakery lane"
                          />
                        </Field>

                        <Field
                          label="City"
                          htmlFor="checkout-city"
                          required
                          error={errors.city}
                          errorId="checkout-city-error"
                        >
                          <Input
                            id="checkout-city"
                            value={form.city}
                            onChange={(event) => updateField('city', event.target.value)}
                            autoComplete="address-level2"
                            invalid={Boolean(errors.city)}
                            aria-describedby={errors.city ? 'checkout-city-error' : undefined}
                          />
                        </Field>

                        <Field
                          label="State"
                          htmlFor="checkout-state"
                          required
                          error={errors.state}
                          errorId="checkout-state-error"
                        >
                          <Input
                            id="checkout-state"
                            value={form.state}
                            onChange={(event) => updateField('state', event.target.value)}
                            autoComplete="address-level1"
                            invalid={Boolean(errors.state)}
                            aria-describedby={errors.state ? 'checkout-state-error' : undefined}
                          />
                        </Field>

                        <Field
                          label="Delivery instructions"
                          htmlFor="checkout-delivery-notes"
                          optional
                          className="sm:col-span-2"
                        >
                          <Textarea
                            id="checkout-delivery-notes"
                            rows={3}
                            maxLength={200}
                            value={form.deliveryInstructions}
                            onChange={(event) => updateField('deliveryInstructions', event.target.value)}
                            placeholder="Gate code, who to call, where to leave the cake…"
                          />
                        </Field>

                        <Field
                          label="Google Maps location"
                          htmlFor="checkout-map-link"
                          optional
                          className="sm:col-span-2"
                          hint="Paste the Google Maps share link for your address so the delivery team finds it quickly."
                          error={errors.mapLink}
                          errorId="checkout-map-link-error"
                        >
                          <Input
                            id="checkout-map-link"
                            type="url"
                            inputMode="url"
                            value={form.mapLink}
                            onChange={(event) => updateField('mapLink', event.target.value)}
                            placeholder="https://maps.app.goo.gl/…"
                            invalid={Boolean(errors.mapLink)}
                            aria-describedby={errors.mapLink ? 'checkout-map-link-error' : undefined}
                          />
                        </Field>
                      </div>
                    ) : null}

                    <p className="mt-4 flex items-start gap-2 text-[0.7rem] leading-relaxed text-muted">
                      <Truck className="mt-0.5 size-3.5 shrink-0 text-brand" />
                      We deliver within your selected window. Someone must be available to receive
                      the cake; we cannot leave cakes unattended.
                    </p>
                  </div>
                )}
              </section>
            ) : null}

            {step === 3 ? (
              <section aria-labelledby="step-payment">
                <h2 id="step-payment" className="font-display text-2xl text-ink">
                  03 · Payment
                </h2>
                <p className="mt-1 text-[0.8rem] text-muted">
                  Pay a {policy.advancePercent}% advance to reserve your cake, or settle the full
                  amount now. Pay by UPI first, then enter the reference to send your order. Every
                  payment is reviewed manually.
                </p>

                {customerStatus === 'authenticated' && loyalty?.config?.enabled ? (
                  <div className="mt-5 rounded-md border border-champagne/50 bg-champagne/[0.12] p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.15em] text-ink">
                          <Gift className="size-3.5 text-brand" /> Loyalty points
                        </p>
                        <p className="mt-1 text-[0.76rem] text-muted">
                          {loyalty.balance} points available · 1 point ={' '}
                          {formatINRPrecise(loyalty.config.redemptionPointValuePaise)}
                        </p>
                      </div>
                      <Badge tone="champagne">{customer.name?.split(' ')[0]}</Badge>
                    </div>

                    {redeemPoints > 0 ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-success/25 bg-success/[0.06] px-3 py-2 text-[0.72rem]">
                        <span className="text-success">
                          {serverQuote?.loyalty?.points ?? redeemPoints} points applied
                          {serverQuote?.loyalty?.discountPaise
                            ? ` · −${formatINR(serverQuote.loyalty.discountPaise)}`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setRedeemPoints(0)
                            setRedeemInput('')
                            setLoyaltyError('')
                          }}
                          className="text-[0.62rem] uppercase tracking-[0.12em] text-muted hover:text-danger"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap items-start gap-2">
                        <Input
                          type="number"
                          min={loyalty.config.minRedeemPoints}
                          max={Math.min(
                            loyalty.config.maxRedeemPointsPerOrder,
                            loyalty.balance,
                          )}
                          step={10}
                          value={redeemInput}
                          onChange={(event) => setRedeemInput(event.target.value)}
                          placeholder={`Min ${loyalty.config.minRedeemPoints} points`}
                          className="h-10 max-w-[12rem] text-[0.78rem]"
                          aria-label="Loyalty points to redeem"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-10"
                          onClick={() => {
                            const points = Number(redeemInput)
                            if (!Number.isInteger(points) || points < loyalty.config.minRedeemPoints) {
                              setLoyaltyError(
                                `Redeem at least ${loyalty.config.minRedeemPoints} points.`,
                              )
                              return
                            }
                            setLoyaltyError('')
                            setRedeemPoints(points)
                          }}
                        >
                          Apply points
                        </Button>
                      </div>
                    )}

                    {loyaltyError ? (
                      <p role="alert" className="mt-2 text-[0.72rem] text-danger">
                        {loyaltyError}
                      </p>
                    ) : (
                      <p className="mt-2 text-[0.66rem] leading-relaxed text-muted">
                        Redeem from {loyalty.config.minRedeemPoints} points on orders of{' '}
                        {formatINR(loyalty.config.minOrderPaiseForRedemption)} or more. Points are
                        deducted only when the order is placed, and returned if it is cancelled.
                      </p>
                    )}
                  </div>
                ) : customerStatus === 'anonymous' ? (
                  <p className="mt-4 text-[0.72rem] text-muted">
                    <Link to="/account" className="text-brand underline underline-offset-4">
                      Sign in
                    </Link>{' '}
                    to use loyalty points on this order.
                  </p>
                ) : null}

                <div className="mt-6">
                  <OptionGroup
                    legend="How would you like to pay?"
                    gridClassName="grid-cols-1 sm:grid-cols-2"
                    className="border-t-0 pt-0"
                  >
                    <OptionCard
                      label="Pay advance"
                      meta={`${formatINR(totals.advance)} now`}
                      note={`Balance ${formatINR(
                        totals.total - totals.advance,
                      )} due before pickup or delivery.`}
                      selected={form.paymentChoice === 'advance'}
                      onClick={() => updateField('paymentChoice', 'advance')}
                      showPrice={false}
                    />
                    {policy.allowFullPayment ? (
                      <OptionCard
                        label="Pay in full"
                        meta={`${formatINR(totals.total)} now`}
                        note="Nothing due at pickup or delivery."
                        selected={form.paymentChoice === 'full'}
                        onClick={() => updateField('paymentChoice', 'full')}
                        showPrice={false}
                      />
                    ) : null}
                  </OptionGroup>
                </div>

                <div className="mt-6 rounded-md border border-line/70 bg-paper p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[0.82rem] font-medium text-ink">Pay by UPI now</p>
                    <Badge tone="warning">Pay {formatINR(payableNow)}</Badge>
                  </div>

                  {intentLoading ? (
                    <p className="mt-4 text-[0.75rem] text-muted">Preparing your payment details…</p>
                  ) : null}

                  {intentError ? (
                    <Notice tone="warning" className="mt-4">
                      {intentError}{' '}
                      <button
                        type="button"
                        className="underline underline-offset-4"
                        onClick={() => setIntentNonce((current) => current + 1)}
                      >
                        Try again
                      </button>
                    </Notice>
                  ) : null}

                  {paymentIntent ? (
                    <div className="mt-4 grid gap-5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-start">
                      <div className="flex flex-col items-center gap-2">
                        <CheckoutQr uri={paymentIntent.upiUri} />
                        <a
                          href={paymentIntent.upiUri}
                          className="inline-flex items-center gap-1 text-[0.68rem] text-brand hover:text-ink"
                        >
                          <QrCode className="size-3" /> Open in UPI app
                        </a>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[0.76rem] leading-relaxed text-muted">
                          Pay exactly{' '}
                          <span className="font-medium text-ink">
                            {formatINR(paymentIntent.amountPaise)}
                          </span>{' '}
                          to{' '}
                          <span className="font-medium text-ink">
                            {shop?.payment?.upiName || shop?.name || 'the bakery'}
                          </span>
                          .
                        </p>
                        <p className="mt-1.5 text-[0.72rem] leading-relaxed text-muted">
                          UPI ID:{' '}
                          <span className="font-medium text-ink">
                            {upiIdFromUri(paymentIntent.upiUri)}
                          </span>
                          {' · '}Ref{' '}
                          <span className="font-medium text-ink">{paymentIntent.reference}</span>
                        </p>
                        <p className="mt-2 text-[0.72rem] leading-relaxed text-muted">
                          Scan the QR or open your UPI app, pay the amount, then enter the UTR below.
                          Your order is sent only when you submit the reference.
                        </p>

                        <div className="mt-4">
                          <Field
                            label="UTR / reference number"
                            htmlFor="checkout-utr"
                            required
                            hint="Find this in your UPI app after paying."
                            error={utrError || errors.utr}
                            errorId="checkout-utr-error"
                          >
                            <Input
                              id="checkout-utr"
                              value={utr}
                              onChange={(event) => {
                                setUtr(event.target.value.toUpperCase())
                                if (utrError) setUtrError('')
                                if (errors.utr) {
                                  setErrors((current) => ({ ...current, utr: undefined }))
                                }
                              }}
                              placeholder="12-digit UPI reference"
                              maxLength={30}
                              invalid={Boolean(utrError || errors.utr)}
                              aria-describedby={
                                utrError || errors.utr ? 'checkout-utr-error' : undefined
                              }
                            />
                          </Field>
                        </div>

                        <p className="mt-3 flex items-start gap-2 text-[0.68rem] text-muted">
                          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand" />
                          Never share your UPI PIN. Every transfer is reviewed manually before the
                          order is confirmed.
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>

                {quoteError ? (
                  <Notice tone="warning" className="mt-4">
                    We’ll recheck the latest price when you place the order. {quoteError}
                  </Notice>
                ) : null}
                {submitError ? (
                  <p role="alert" className="mt-4 text-[0.78rem] text-danger">
                    {submitError}
                  </p>
                ) : null}

                <label className="mt-6 flex cursor-pointer items-start gap-2.5 text-[0.74rem] leading-relaxed text-muted">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(event) => {
                      setTermsAccepted(event.target.checked)
                      if (errors.terms) setErrors((current) => ({ ...current, terms: undefined }))
                    }}
                    className="mt-0.5 size-4 shrink-0 accent-brand"
                    aria-describedby={errors.terms ? 'payment-terms-error' : undefined}
                  />
                  <span>
                    I agree to the{' '}
                    <Link to="/policies/terms" className="text-ink underline underline-offset-4">
                      terms & conditions
                    </Link>{' '}
                    and{' '}
                    <Link to="/policies/refunds" className="text-ink underline underline-offset-4">
                      refund policy
                    </Link>
                    , and understand that payment is verified manually.
                  </span>
                </label>
                {errors.terms ? (
                  <p id="payment-terms-error" role="alert" className="mt-1 text-[0.75rem] text-danger">
                    {errors.terms}
                  </p>
                ) : null}

                <div className="mt-6 rounded-md border border-line/70 bg-sand/30 p-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-[0.68rem] uppercase tracking-[0.14em] text-muted">
                      Payable now
                    </span>
                    <span className="font-display text-2xl tabular-nums text-ink">
                      {formatINR(payableNow)}
                    </span>
                  </div>
                  <p className="mt-1 text-[0.68rem] text-muted">
                    {form.paymentChoice === 'advance'
                      ? `${formatINR(
                          totals.total - payableNow,
                        )} balance due before pickup or delivery.`
                      : 'Paid in full. Nothing due at handover.'}
                  </p>
                </div>
              </section>
            ) : null}

            <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line/60 pt-6">
              {step > 1 ? (
                <Button variant="ghost" onClick={goBack} icon={ArrowLeft}>
                  Back
                </Button>
              ) : null}

              {step < 3 ? (
                <Button onClick={goForward} trailingIcon={ArrowRight} className="min-w-[13rem]">
                  {step === 1 ? 'Continue to fulfilment' : 'Continue to payment'}
                </Button>
              ) : (
                <Button
                  onClick={placeOrder}
                  disabled={placing || intentLoading || !paymentIntent}
                  className="min-w-[13rem]"
                >
                  {placing
                    ? 'Checking payment & placing order…'
                    : intentLoading
                      ? 'Preparing payment…'
                      : `I have paid · Place order · ${formatINR(payableNow)}`}
                </Button>
              )}

              <button
                type="button"
                onClick={openCart}
                className="text-[0.66rem] uppercase tracking-[0.14em] text-muted underline-offset-4 hover:text-ink hover:underline"
              >
                Edit bag
              </button>
            </div>
          </div>

          <aside className="order-first lg:order-none lg:sticky lg:top-28">
            <div className="rounded-md border border-line/70 bg-paper">
              <div className="flex items-center justify-between gap-3 border-b border-line/60 px-5 py-4">
                <h2 className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
                  Order summary
                </h2>
                <button
                  type="button"
                  onClick={openCart}
                  className="text-[0.62rem] uppercase tracking-[0.12em] text-muted hover:text-brand"
                >
                  Edit
                </button>
              </div>

              <ul className="max-h-[38vh] divide-y divide-line/50 overflow-y-auto px-5 lg:max-h-none">
                {items.map((item) => (
                  <li key={item.key} className="flex gap-3 py-4">
                    <SmartImage
                      src={
                        getProductBySlug(item.slug)?.images?.[0]?.src ||
                        getProductById(item.productId)?.images?.[0]?.src ||
                        item.image
                      }
                      alt={item.name}
                      className="h-[4.5rem] w-14 shrink-0 rounded-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.8rem] font-medium text-ink">{item.name}</p>
                      <p className="mt-0.5 line-clamp-2 text-[0.64rem] leading-snug text-muted">
                        {itemConfigSummary(item)}
                      </p>
                      <p className="mt-1 text-[0.64rem] text-muted/75">Qty {item.quantity}</p>
                    </div>
                    <p className="shrink-0 text-[0.74rem] tabular-nums text-ink">
                      {formatINR(item.unitPrice * item.quantity)}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="border-t border-line/60 px-5 py-4">
                {appliedCoupon && couponResult?.ok ? (
                  <div className="flex items-center justify-between gap-3 rounded-sm border border-success/25 bg-success/[0.06] px-3 py-2 text-[0.7rem]">
                    <span className="flex items-center gap-1.5 text-success">
                      <Check className="size-3.5" /> {appliedCoupon}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums text-success">{activeCouponText}</span>
                      <button
                        type="button"
                        onClick={removeCoupon}
                        aria-label="Remove coupon"
                        className="text-muted hover:text-danger"
                      >
                        <X className="size-3.5" />
                      </button>
                    </span>
                  </div>
                ) : (
                  <form onSubmit={applyCoupon}>
                    <label htmlFor="coupon" className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">
                      Coupon code
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <Input
                        id="coupon"
                        value={couponInput}
                        onChange={(event) => {
                          setCouponInput(event.target.value.toUpperCase())
                          if (couponMessage) setCouponMessage(null)
                        }}
                        placeholder="BIRTHDAY15"
                        className="h-10 text-[0.75rem] uppercase tracking-[0.06em]"
                      />
                      <Button type="submit" variant="outline" size="sm" className="h-10 shrink-0">
                        Apply
                      </Button>
                    </div>
                  </form>
                )}

                {couponMessage && !appliedCoupon ? (
                  <p
                    className={cn(
                      'mt-2 text-[0.68rem]',
                      couponMessage.tone === 'error' ? 'text-danger' : 'text-success',
                    )}
                    role={couponMessage.tone === 'error' ? 'alert' : undefined}
                  >
                    {couponMessage.text}
                  </p>
                ) : null}

                {appliedCoupon && couponResult?.pending ? (
                  <p className="mt-2 text-[0.68rem] text-muted">Checking {appliedCoupon}…</p>
                ) : null}

                {appliedCoupon && couponResult && !couponResult.ok && !couponResult.pending ? (
                  <p className="mt-2 text-[0.68rem] text-danger" role="alert">
                    {couponResult.message}{' '}
                    <button type="button" onClick={removeCoupon} className="underline">
                      Remove
                    </button>
                  </p>
                ) : null}

                <dl className="mt-4 space-y-2 text-[0.75rem]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Subtotal</dt>
                    <dd className="tabular-nums text-ink">{formatINR(totals.subtotal)}</dd>
                  </div>
                  {totals.discount > 0 ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Discount</dt>
                      <dd className="tabular-nums text-success">− {formatINR(totals.discount)}</dd>
                    </div>
                  ) : null}
                  {totals.loyaltyDiscount > 0 ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">
                        Loyalty ({serverQuote?.loyalty?.points ?? redeemPoints} pts)
                      </dt>
                      <dd className="tabular-nums text-success">
                        − {formatINR(totals.loyaltyDiscount)}
                      </dd>
                    </div>
                  ) : null}
                  {form.fulfilment === 'delivery' ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Delivery</dt>
                      <dd className="tabular-nums text-ink">
                        {!deliveryZone
                          ? 'Enter PIN code'
                          : totals.deliveryFee === 0
                            ? 'Complimentary'
                            : formatINR(totals.deliveryFee)}
                      </dd>
                    </div>
                  ) : (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Pickup</dt>
                      <dd className="text-ink">{pickupPlace} · free</dd>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between gap-3 border-t border-line/60 pt-2.5">
                    <dt className="text-[0.64rem] uppercase tracking-[0.14em] text-muted">Total</dt>
                    <dd className="font-display text-2xl tabular-nums text-ink">
                      {formatINR(totals.total)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 border-t border-line/60 pt-3">
                  <div className="flex justify-between gap-3 text-[0.72rem]">
                    <span className="text-muted">Payable now</span>
                    <span className="font-medium tabular-nums text-ink">
                      {formatINR(totals.payableNow)}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between gap-3 text-[0.72rem]">
                    <span className="text-muted">Balance before pickup or delivery</span>
                    <span className="tabular-nums text-ink">
                      {formatINR(totals.total - totals.payableNow)}
                    </span>
                  </div>
                </div>

                <p className="mt-3 text-[0.64rem] leading-relaxed text-muted/80">
                  {brand.checkout.taxNote} Your order is sent after you submit the UPI reference.
                  Payment is verified manually before the order is confirmed.
                </p>
              </div>
            </div>
          </aside>
        </div>
        )}
      </Container>
    </div>
  )
}
