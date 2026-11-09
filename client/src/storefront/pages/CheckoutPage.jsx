import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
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
import { Notice } from '../../design-system/components/feedback/Notice'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { formatINR } from '../../design-system/utilities/money'
import { formatDay, formatLongDate, fromISODate } from '../../design-system/utilities/dates'
import { readJSON, writeJSON, removeKey } from '../../design-system/utilities/storage'
import { brand } from '../data/brand'
import { checkDelivery, calculateDeliveryFee } from '../data/delivery'
import { useCatalog } from '../lib/CatalogContext'
import { shopApi } from '../lib/api'
import { rememberOrderPhone, rememberOrderSummary } from '../lib/orderAccess'
import {
  calculateOrderTotals,
  cartSubtotal,
  isEmailValid,
  isPhoneValid,
  itemConfigSummary,
  validateCoupon,
} from '../lib/pricing'
import { useCartStore } from '../store/cart'
import { cn } from '../../design-system/utilities/cn'

const DRAFT_KEY = 'atelier.checkoutDraft.v1'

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
  deliveryInstructions: '',
  paymentChoice: 'advance',
}

const steps = [
  { label: 'Your details', short: 'Details' },
  { label: 'Pickup or delivery', short: 'Fulfilment' },
  { label: 'Payment', short: 'Payment' },
]

export function CheckoutPage() {
  useDocumentMeta(
    'Checkout — The Cake Atelier',
    'Complete your cake order with pickup, UPI advance payment and manual payment verification.',
  )

  const items = useCartStore((state) => state.items)
  const clearCart = useCartStore((state) => state.clearCart)
  const openCart = useCartStore((state) => state.openCart)
  const navigate = useNavigate()
  const { shop } = useCatalog()

  const policy = shop?.checkout ?? brand.checkout
  const [initialDraft] = useState(() => readJSON(DRAFT_KEY, null) ?? {})
  const [form, setForm] = useState(() => ({ ...defaultForm, ...(initialDraft.form ?? {}) }))
  const [step, setStep] = useState(() => {
    const saved = Number(initialDraft.step)
    return saved >= 1 && saved <= 3 ? saved : 1
  })
  const [errors, setErrors] = useState({})
  const [appliedCoupon, setAppliedCoupon] = useState(initialDraft.appliedCoupon ?? '')
  const [couponInput, setCouponInput] = useState(initialDraft.appliedCoupon ?? '')
  const [couponMessage, setCouponMessage] = useState(null)
  const [deliveryCheck, setDeliveryCheck] = useState(null)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [pickupDays, setPickupDays] = useState([])
  const [pickupLoading, setPickupLoading] = useState(true)
  const [pickupError, setPickupError] = useState(null)
  const [pickupNonce, setPickupNonce] = useState(0)
  const [serverQuote, setServerQuote] = useState(null)
  const [quoteError, setQuoteError] = useState(null)
  const [placing, setPlacing] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const subtotal = cartSubtotal(items)

  useEffect(() => {
    if (form.fulfilment !== 'pickup') {
      setForm((current) => ({ ...current, fulfilment: 'pickup' }))
    }
  }, [form.fulfilment])

  useEffect(() => {
    let active = true
    setPickupLoading(true)
    setPickupError(null)
    shopApi
      .getPickupDays(10)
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
  }, [pickupNonce])

  useEffect(() => {
    if (pickupDays.length === 0) return
    if (!form.pickupDate || !pickupDays.some((day) => day.iso === form.pickupDate)) {
      setForm((current) => ({ ...current, pickupDate: pickupDays[0]?.iso ?? '', pickupSlot: '' }))
    }
  }, [form.pickupDate, pickupDays])

  useEffect(() => {
    if (items.length === 0) return
    writeJSON(DRAFT_KEY, { form, step, appliedCoupon })
  }, [form, step, appliedCoupon, items.length])

  useEffect(() => {
    if (items.length === 0) {
      setServerQuote(null)
      return undefined
    }

    let active = true
    setQuoteError(null)
    shopApi
      .calculateCheckout({
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          selections: item.selections ?? {},
          message: item.message || undefined,
          notes: item.notes || undefined,
        })),
        couponCode: appliedCoupon || undefined,
      })
      .then((quote) => {
        if (active) setServerQuote(quote)
      })
      .catch((error) => {
        if (active) {
          setServerQuote(null)
          setQuoteError(error?.message || 'Your bag could not be priced.')
        }
      })

    return () => {
      active = false
    }
  }, [items, appliedCoupon])

  const couponResult = appliedCoupon ? validateCoupon(appliedCoupon, subtotal) : null
  const discount = couponResult?.ok ? couponResult.discount : 0

  const zone = deliveryCheck?.status === 'available' ? deliveryCheck.zone : null
  const deliveryFee = 0

  const localTotals = calculateOrderTotals({
    items,
    discount,
    deliveryFee,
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
      deliveryFee: 0,
      total,
      advance,
      payableNow,
      balance: Math.max(0, total - payableNow),
    }
  }, [serverQuote, localTotals, form.paymentChoice])

  const selectedDay = pickupDays.find((day) => day.iso === form.pickupDate) ?? null
  const selectedSlot = selectedDay?.slots.find((slot) => slot.id === form.pickupSlot) ?? null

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

  function validateStepOne() {
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Please tell us your name.'
    if (!isPhoneValid(form.phone)) next.phone = 'Enter a valid 10-digit Indian mobile number.'
    if (form.email.trim() && !isEmailValid(form.email)) {
      next.email = 'Enter a valid email address, or leave this blank.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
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
      if (deliveryCheck?.status !== 'available') {
        next.pincode = 'Check a serviceable PIN code before continuing.'
      } else if (subtotal < deliveryCheck.zone.minOrder) {
        next.pincode = `Delivery to ${deliveryCheck.zone.area} starts at ${formatINR(deliveryCheck.zone.minOrder)}.`
      }
      if (form.address1.trim().length < 5) {
        next.address1 = 'Enter your house or flat number and street.'
      }
      if (!form.area.trim()) next.area = 'Enter your area or locality.'
      if (!form.city.trim()) next.city = 'Enter your city.'
      if (!form.state.trim()) next.state = 'Enter your state.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function validateStepThree() {
    const next = {}
    if (!termsAccepted) {
      next.terms = 'Please accept the terms and refund policy to place the order.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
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

  function handleDeliveryCheck() {
    const result = checkDelivery(form.pincode)
    setDeliveryCheck(result)
    if (result.status === 'available') {
      setErrors((current) => ({ ...current, pincode: undefined }))
    }
  }

  function applyCoupon(event) {
    event.preventDefault()
    const result = validateCoupon(couponInput, subtotal)
    if (result.ok) {
      setAppliedCoupon(result.coupon.code)
      setCouponInput(result.coupon.code)
      setCouponMessage({ tone: 'success', text: result.message })
      toast.success('Coupon applied', { description: result.message })
    } else {
      setCouponMessage({ tone: 'error', text: result.message })
    }
  }

  function removeCoupon() {
    setAppliedCoupon('')
    setCouponInput('')
    setCouponMessage(null)
  }

  async function placeOrder() {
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
      const result = await shopApi.placeOrder({
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          selections: item.selections ?? {},
          message: item.message || undefined,
          notes: item.notes || undefined,
        })),
        couponCode: appliedCoupon || undefined,
        customer: {
          name: form.name.trim(),
          phone,
          email: form.email.trim() || undefined,
        },
        pickup: {
          date: form.pickupDate,
          windowId: form.pickupSlot,
          instructions: form.notes.trim() || undefined,
        },
        paymentChoice: form.paymentChoice === 'full' ? 'FULL' : 'ADVANCE',
        notes: form.notes.trim() || undefined,
      })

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
      removeKey(DRAFT_KEY)
      toast.success('Order placed', {
        description: `Order ${result.order.code} is reserved. Pay by UPI to confirm it.`,
      })
      navigate(`/order/${result.order.code}`, {
        state: { justPlaced: true, phone, payment: result.payment },
      })
    } catch (error) {
      if (['PICKUP_FULL', 'PICKUP_WINDOW_NOT_FOUND'].includes(error.code)) {
        setStep(2)
        setPickupNonce((current) => current + 1)
      }
      if (error.code?.startsWith('COUPON')) {
        setCouponMessage({ tone: 'error', text: error.message })
      }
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
        description={`Complete your order in three short steps. Cakes are made to order and pickup is from our ${brand.address.line2} studio.`}
      />

      <Container className="py-8 sm:py-10">
        <div className="mb-8 max-w-3xl">
          <Stepper steps={steps} current={step - 1} onStepClick={(index) => setStep(index + 1)} />
          <p className="mt-3 hidden text-[0.66rem] text-muted/75 sm:block">
            Progress is saved on this device. No order exists until you place it at the final step.
          </p>
        </div>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-12">
          <div>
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
                      placeholder="Aarohi Sharma"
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
                      placeholder="98220 41206"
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
                      placeholder="you@example.com"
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
                  Pickup from our Koregaon Park studio is the only option for now. Local delivery is
                  coming soon.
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
                      meta="Koregaon Park · no charge"
                      note={brand.pickupNote}
                      selected={form.fulfilment === 'pickup'}
                      onClick={() => {
                        updateField('fulfilment', 'pickup')
                        updateField('paymentChoice', form.paymentChoice)
                      }}
                      showPrice={false}
                    />
                    <OptionCard
                      label="Local delivery"
                      meta="Coming soon"
                      note="We currently bake for studio pickup only."
                      selected={false}
                      disabled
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
                      <p className="text-[0.65rem] text-muted">Earliest availability shown</p>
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

                    <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-2">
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

                    <div className="mt-5">
                      <h3 className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
                        Choose a pickup window
                      </h3>
                      <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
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

                    <Notice tone="neutral" className="mt-5">
                      {brand.pickupNote} Selected date:{' '}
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
                              setDeliveryCheck(null)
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
                        onClick={handleDeliveryCheck}
                        className="mt-[1.65rem] shrink-0"
                      >
                        Check
                      </Button>
                    </div>

                    {deliveryCheck && deliveryCheck.status !== 'available' ? (
                      <Notice tone="warning" className="mt-4">
                        {deliveryCheck.message}
                      </Notice>
                    ) : null}

                    {zone ? (
                      <Notice tone="success" className="mt-4">
                        <span className="font-medium text-ink">{deliveryCheck.message}</span> Delivery
                        fee {formatINR(calculateDeliveryFee(zone, subtotal))} · minimum order{' '}
                        {formatINR(zone.minOrder)} · {zone.eta}.
                      </Notice>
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
                  amount now. Every payment is reviewed manually.
                </p>

                <div className="mt-6">
                  <OptionGroup
                    legend="How would you like to pay?"
                    gridClassName="grid-cols-1 sm:grid-cols-2"
                    className="border-t-0 pt-0"
                  >
                    <OptionCard
                      label="Pay advance"
                      meta={`${formatINR(totals.advance)} now`}
                      note={`Balance ${formatINR(totals.total - totals.advance)} due before pickup.`}
                      selected={form.paymentChoice === 'advance'}
                      onClick={() => updateField('paymentChoice', 'advance')}
                      showPrice={false}
                    />
                    {policy.allowFullPayment ? (
                      <OptionCard
                        label="Pay in full"
                        meta={`${formatINR(totals.total)} now`}
                        note="Nothing due at pickup."
                        selected={form.paymentChoice === 'full'}
                        onClick={() => updateField('paymentChoice', 'full')}
                        showPrice={false}
                      />
                    ) : null}
                  </OptionGroup>
                </div>

                <div className="mt-6 flex items-start gap-3 rounded-md border border-line/70 bg-paper p-5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                    <QrCode className="size-5" strokeWidth={1.5} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[0.82rem] font-medium text-ink">
                      Pay by UPI on your confirmation page
                    </p>
                    <p className="mt-1 text-[0.75rem] leading-relaxed text-muted">
                      We’ll create order <span className="font-medium text-ink">{formatINR(totals.payableNow)}</span>{' '}
                      and show a unique payment QR and reference. Pay in your UPI app, then enter the
                      UTR there so the studio can verify the transfer.
                    </p>
                    <p className="mt-3 flex items-start gap-2 text-[0.68rem] text-muted">
                      <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand" />
                      Never share your UPI PIN. Every transfer is reviewed manually before the order
                      is confirmed.
                    </p>
                  </div>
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
                      {formatINR(totals.payableNow)}
                    </span>
                  </div>
                  <p className="mt-1 text-[0.68rem] text-muted">
                    {form.paymentChoice === 'advance'
                      ? `${formatINR(totals.total - totals.advance)} balance due before pickup.`
                      : 'Paid in full. Nothing due at pickup.'}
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
                <Button onClick={placeOrder} disabled={placing} className="min-w-[13rem]">
                  {placing ? 'Placing order…' : `Place order · ${formatINR(totals.payableNow)}`}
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

          <aside className="lg:sticky lg:top-28">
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

              <ul className="divide-y divide-line/50 px-5">
                {items.map((item) => (
                  <li key={item.key} className="flex gap-3 py-4">
                    <SmartImage
                      src={item.image}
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

                {appliedCoupon && couponResult && !couponResult.ok ? (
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
                  {form.fulfilment === 'delivery' ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Delivery</dt>
                      <dd className="tabular-nums text-ink">
                        {totals.deliveryFee === 0 ? 'Complimentary' : formatINR(totals.deliveryFee)}
                      </dd>
                    </div>
                  ) : (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Pickup</dt>
                      <dd className="text-ink">Koregaon Park · free</dd>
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
                    <span className="text-muted">Balance before pickup</span>
                    <span className="tabular-nums text-ink">
                      {formatINR(totals.total - totals.payableNow)}
                    </span>
                  </div>
                </div>

                <p className="mt-3 text-[0.64rem] leading-relaxed text-muted/80">
                  {brand.checkout.taxNote} Payment is verified manually; your order is confirmed only
                  after the advance is approved.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </Container>
    </div>
  )
}
