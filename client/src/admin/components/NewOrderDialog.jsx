import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../../design-system/components/buttons/Button'
import { Dialog } from '../../design-system/components/overlays/Dialog'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Select } from '../../design-system/components/forms/Select'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { formatINR } from '../../design-system/utilities/money'
import { formatDay, formatLongDate, fromISODate } from '../../design-system/utilities/dates'
import { adminApi } from '../lib/adminApi'

function newItem() {
  return {
    key: crypto.randomUUID?.() ?? String(Date.now() + Math.random()),
    productId: '',
    quantity: 1,
    selections: {},
    message: '',
    notes: '',
  }
}

function defaultSelections(product) {
  const selections = {}
  for (const option of product?.options ?? []) {
    const fallback =
      option.values.find((value) => value.isDefault && value.isAvailable) ??
      option.values.find((value) => value.isAvailable)
    if (fallback) selections[option.id] = option.type === 'MULTI' ? [] : [fallback.id]
  }
  return selections
}

function linePrice(product, item) {
  if (!product) return 0
  let unit = product.basePricePaise ?? 0
  for (const option of product.options ?? []) {
    const chosen = item.selections?.[option.id] ?? []
    for (const valueId of chosen) {
      const value = option.values.find((entry) => entry.id === valueId)
      unit += value?.priceDeltaPaise ?? 0
    }
  }
  return unit * (Number(item.quantity) || 0)
}

export function NewOrderDialog({ onClose, onSaved }) {
  const [products, setProducts] = useState([])
  const [availabilityDays, setAvailabilityDays] = useState([])
  const [availability, setAvailability] = useState({
    loading: false,
    error: '',
    delivery: null,
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [items, setItems] = useState([newItem()])
  const [customer, setCustomer] = useState({ name: '', phone: '', email: '' })
  const [fulfilment, setFulfilment] = useState('PICKUP')
  const [date, setDate] = useState('')
  const [windowId, setWindowId] = useState('')
  const [pickupAddress, setPickupAddress] = useState('')
  const [instructions, setInstructions] = useState('')
  const [notes, setNotes] = useState('')
  const [paymentChoice, setPaymentChoice] = useState('ADVANCE')
  const [address, setAddress] = useState({
    line1: '',
    line2: '',
    area: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
    mapUrl: '',
  })

  useEffect(() => {
    let active = true
    adminApi
      .listCatalogueProducts({ status: 'ACTIVE', limit: 100 })
      .then((catalogue) => {
        if (!active) return
        setProducts(catalogue.products ?? [])
      })
      .catch((error) => {
        if (active) setLoadError(error?.message || 'The cake list could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    setDate('')
    setWindowId('')

    if (fulfilment === 'PICKUP') {
      setAvailability({ loading: true, error: '', delivery: null })
      adminApi
        .getPickupAvailability(21)
        .then((days) => {
          if (!active) return
          setAvailabilityDays(days)
          setAvailability({ loading: false, error: '', delivery: null })
        })
        .catch((error) => {
          if (!active) return
          setAvailabilityDays([])
          setAvailability({ loading: false, error: error?.message || '', delivery: null })
        })
      return () => {
        active = false
      }
    }

    const pincode = address.pincode.replace(/\D/g, '').slice(0, 6)
    if (pincode.length !== 6) {
      setAvailabilityDays([])
      setAvailability({
        loading: false,
        error: pincode.length ? 'Enter a complete 6-digit PIN code to see delivery dates.' : '',
        delivery: null,
      })
      return () => {
        active = false
      }
    }

    setAvailability({ loading: true, error: '', delivery: null })
    const timer = window.setTimeout(() => {
      adminApi
        .getDeliveryAvailability(pincode, 21)
        .then((delivery) => {
          if (!active) return
          setAvailabilityDays(delivery?.available ? delivery.days ?? [] : [])
          setAvailability({
            loading: false,
            error: delivery?.available ? '' : delivery?.message || 'Delivery is unavailable.',
            delivery,
          })
        })
        .catch((error) => {
          if (!active) return
          setAvailabilityDays([])
          setAvailability({ loading: false, error: error?.message || '', delivery: null })
        })
    }, 320)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [fulfilment, address.pincode])

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  )

  useEffect(() => {
    if (!availabilityDays.length) return
    setDate((current) => {
      if (availabilityDays.some((day) => day.date === current)) return current
      return availabilityDays.find((day) => day.available)?.date ?? availabilityDays[0].date
    })
  }, [availabilityDays])

  useEffect(() => {
    const day = availabilityDays.find((entry) => entry.date === date)
    if (!day) return
    const openSlots = day.slots.filter((slot) => slot.available)
    setWindowId((current) =>
      openSlots.some((slot) => slot.id === current) ? current : openSlots[0]?.id ?? '',
    )
  }, [availabilityDays, date])
  const estimatedTotal = items.reduce(
    (sum, item) => sum + linePrice(productById.get(item.productId), item),
    0,
  )
  const selectedDay = availabilityDays.find((day) => day.date === date) ?? null
  const selectedSlot = selectedDay?.slots.find((slot) => slot.id === windowId) ?? null

  function updateItem(key, updates) {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...updates } : item)),
    )
  }

  function chooseProduct(item, productId) {
    const product = productById.get(productId)
    updateItem(item.key, { productId, selections: defaultSelections(product) })
  }

  function toggleOption(item, option, valueId) {
    const current = item.selections?.[option.id] ?? []
    if (option.type === 'SINGLE') {
      updateItem(item.key, { selections: { ...item.selections, [option.id]: [valueId] } })
      return
    }
    const next = current.includes(valueId)
      ? current.filter((entry) => entry !== valueId)
      : [...current, valueId]
    updateItem(item.key, { selections: { ...item.selections, [option.id]: next } })
  }

  async function submit(event) {
    event.preventDefault()
    if (!customer.name.trim() || !customer.phone.trim()) {
      toast.error('Add the customer’s name and mobile number.')
      return
    }
    if (items.some((item) => !item.productId)) {
      toast.error('Choose a cake for every line.')
      return
    }
    if (!date) {
      toast.error(`Choose a ${fulfilment === 'DELIVERY' ? 'delivery' : 'pickup'} date.`)
      return
    }
    if (!windowId || !selectedSlot || !selectedSlot.available) {
      toast.error(`Choose an open ${fulfilment === 'DELIVERY' ? 'delivery' : 'pickup'} window.`)
      return
    }
    if (
      fulfilment === 'DELIVERY' &&
      (!address.line1.trim() || !address.area.trim() || !address.city.trim() || !address.state.trim())
    ) {
      toast.error('Complete the delivery address before creating the order.')
      return
    }

    setSubmitting(true)
    try {
      const order = await adminApi.createOrder({
        customer: {
          name: customer.name.trim(),
          phone: customer.phone.trim(),
          email: customer.email.trim() || undefined,
        },
        items: items.map((item) => ({
          productId: item.productId,
          quantity: Number(item.quantity) || 1,
          selections: item.selections ?? {},
          ...(item.message.trim() ? { message: item.message.trim() } : {}),
          ...(item.notes.trim() ? { notes: item.notes.trim() } : {}),
        })),
        fulfilment,
        ...(fulfilment === 'PICKUP'
          ? {
              pickup: {
                date,
                windowId,
                ...(pickupAddress.trim() ? { address: pickupAddress.trim() } : {}),
                ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
              },
            }
          : {
              delivery: {
                date,
                windowId,
                address: {
                  line1: address.line1.trim(),
                  ...(address.line2.trim() ? { line2: address.line2.trim() } : {}),
                  area: address.area.trim(),
                  ...(address.landmark.trim() ? { landmark: address.landmark.trim() } : {}),
                  city: address.city.trim(),
                  state: address.state.trim(),
                  pincode: address.pincode.trim(),
                  ...(address.mapUrl.trim() ? { mapUrl: address.mapUrl.trim() } : {}),
                  ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
                },
              },
            }),
        paymentChoice,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      })
      toast.success('Order created', {
        description: `${order.code} is on the desk for ${order.customer?.name || customer.name}.`,
      })
      onSaved(order)
    } catch (error) {
      toast.error('The order could not be created', {
        description: error?.message || 'Check the customer, date and slot, then try again.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open
      size="lg"
      onClose={submitting ? () => {} : onClose}
      title="Take an order"
      description="Create an order for a customer who called, messaged or walked into the studio."
      footer={
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[0.72rem] text-muted">
            Estimate <span className="font-medium text-ink">{formatINR(estimatedTotal)}</span> before
            fees and offers. The server confirms the final total.
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button size="sm" loading={submitting} onClick={submit} disabled={loading || Boolean(loadError)}>
              Create order
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-6 px-6 py-6">
        {loadError ? (
          <p className="rounded-sm border border-danger/30 bg-danger/5 px-3 py-2 text-[0.76rem] text-danger">
            {loadError}
          </p>
        ) : null}

        <section>
          <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-ink">Customer</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Field label="Name" htmlFor="new-order-name" required>
              <Input
                id="new-order-name"
                required
                value={customer.name}
                onChange={(event) => setCustomer((current) => ({ ...current, name: event.target.value }))}
                placeholder="Customer name"
              />
            </Field>
            <Field label="Mobile" htmlFor="new-order-phone" required>
              <Input
                id="new-order-phone"
                required
                type="tel"
                inputMode="numeric"
                value={customer.phone}
                onChange={(event) => setCustomer((current) => ({ ...current, phone: event.target.value }))}
                placeholder="98765 43210"
              />
            </Field>
            <Field label="Email" htmlFor="new-order-email" hint="Optional">
              <Input
                id="new-order-email"
                type="email"
                value={customer.email}
                onChange={(event) => setCustomer((current) => ({ ...current, email: event.target.value }))}
                placeholder="name@email.com"
              />
            </Field>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-ink">Cakes</h3>
            <Button
              variant="outline"
              size="sm"
              icon={Plus}
              onClick={() => setItems((current) => [...current, newItem()])}
              disabled={loading}
            >
              Add cake
            </Button>
          </div>

          <div className="mt-3 space-y-4">
            {items.map((item, index) => {
              const product = productById.get(item.productId)
              return (
                <div key={item.key} className="rounded-md border border-line/70 bg-sand/20 p-4">
                  <div className="grid gap-3 sm:grid-cols-[1fr_6rem_auto] sm:items-end">
                    <Field label={`Cake ${index + 1}`} htmlFor={`new-order-product-${item.key}`} required>
                      <Select
                        id={`new-order-product-${item.key}`}
                        required
                        value={item.productId}
                        onChange={(event) => chooseProduct(item, event.target.value)}
                      >
                        <option value="">{loading ? 'Loading cakes…' : 'Choose a cake'}</option>
                        {products.map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {entry.name} · {formatINR(entry.basePricePaise)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Qty" htmlFor={`new-order-qty-${item.key}`}>
                      <Input
                        id={`new-order-qty-${item.key}`}
                        type="number"
                        min="1"
                        max="20"
                        value={item.quantity}
                        onChange={(event) => updateItem(item.key, { quantity: event.target.value })}
                      />
                    </Field>
                    <div className="flex items-center gap-2 pb-1">
                      <span className="text-[0.74rem] text-muted">
                        {formatINR(linePrice(product, item))}
                      </span>
                      {items.length > 1 ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          aria-label={`Remove cake ${index + 1}`}
                          onClick={() =>
                            setItems((current) => current.filter((entry) => entry.key !== item.key))
                          }
                        />
                      ) : null}
                    </div>
                  </div>

                  {product ? (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {(product.options ?? []).map((option) => (
                        <div key={option.id} className="text-[0.74rem]">
                          <p className="font-medium text-ink">
                            {option.name}
                            {option.isRequired ? ' *' : ''}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {option.values.map((value) => {
                              const selected = (item.selections?.[option.id] ?? []).includes(value.id)
                              return (
                                <button
                                  key={value.id}
                                  type="button"
                                  disabled={!value.isAvailable}
                                  onClick={() => toggleOption(item, option, value.id)}
                                  className={`rounded-full border px-2.5 py-1 text-[0.66rem] transition-colors ${
                                    selected
                                      ? 'border-brand bg-brand text-white'
                                      : 'border-line bg-paper text-ink hover:border-ink'
                                  } disabled:opacity-40`}
                                >
                                  {value.label}
                                  {value.priceDeltaPaise
                                    ? ` +${formatINR(value.priceDeltaPaise)}`
                                    : ''}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Cake message" htmlFor={`new-order-message-${item.key}`}>
                      <Input
                        id={`new-order-message-${item.key}`}
                        maxLength={80}
                        value={item.message}
                        onChange={(event) => updateItem(item.key, { message: event.target.value })}
                      />
                    </Field>
                    <Field label="Line notes" htmlFor={`new-order-line-notes-${item.key}`}>
                      <Input
                        id={`new-order-line-notes-${item.key}`}
                        maxLength={300}
                        value={item.notes}
                        onChange={(event) => updateItem(item.key, { notes: event.target.value })}
                      />
                    </Field>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section>
          <h3 className="text-[0.62rem] font-medium uppercase tracking-[0.18em] text-ink">Schedule</h3>
          <div className="mt-3 max-w-xs">
            <Field label="Fulfilment" htmlFor="new-order-fulfilment">
              <Select
                id="new-order-fulfilment"
                value={fulfilment}
                onChange={(event) => setFulfilment(event.target.value)}
              >
                <option value="PICKUP">Studio pickup</option>
                <option value="DELIVERY">Delivery</option>
              </Select>
            </Field>
          </div>

          {fulfilment === 'DELIVERY' ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Address line 1" htmlFor="new-order-line1" required className="sm:col-span-2">
                <Input
                  id="new-order-line1"
                  required
                  value={address.line1}
                  onChange={(event) => setAddress((current) => ({ ...current, line1: event.target.value }))}
                />
              </Field>
              <Field label="Address line 2" htmlFor="new-order-line2">
                <Input
                  id="new-order-line2"
                  value={address.line2}
                  onChange={(event) => setAddress((current) => ({ ...current, line2: event.target.value }))}
                />
              </Field>
              <Field label="Area" htmlFor="new-order-area" required>
                <Input
                  id="new-order-area"
                  required
                  value={address.area}
                  onChange={(event) => setAddress((current) => ({ ...current, area: event.target.value }))}
                />
              </Field>
              <Field label="Landmark" htmlFor="new-order-landmark">
                <Input
                  id="new-order-landmark"
                  value={address.landmark}
                  onChange={(event) => setAddress((current) => ({ ...current, landmark: event.target.value }))}
                />
              </Field>
              <Field label="City" htmlFor="new-order-city" required>
                <Input
                  id="new-order-city"
                  required
                  value={address.city}
                  onChange={(event) => setAddress((current) => ({ ...current, city: event.target.value }))}
                />
              </Field>
              <Field label="State" htmlFor="new-order-state" required>
                <Input
                  id="new-order-state"
                  required
                  value={address.state}
                  onChange={(event) => setAddress((current) => ({ ...current, state: event.target.value }))}
                />
              </Field>
              <Field label="PIN code" htmlFor="new-order-pincode" required>
                <Input
                  id="new-order-pincode"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={address.pincode}
                  onChange={(event) =>
                    setAddress((current) => ({ ...current, pincode: event.target.value }))
                  }
                />
              </Field>
              <Field
                label="Google Maps link"
                htmlFor="new-order-map-link"
                optional
                className="sm:col-span-2"
                hint="Paste the customer's Google Maps share link so the delivery team can find the address."
              >
                <Input
                  id="new-order-map-link"
                  type="url"
                  value={address.mapUrl}
                  onChange={(event) =>
                    setAddress((current) => ({ ...current, mapUrl: event.target.value }))
                  }
                  placeholder="https://maps.app.goo.gl/…"
                />
              </Field>
            </div>
          ) : (
            <div className="mt-4">
              <Field
                label="Pickup address"
                htmlFor="new-order-pickup-address"
                optional
                hint="Leave blank to use the studio address from Shop settings. Add one for a different collection point."
              >
                <Input
                  id="new-order-pickup-address"
                  value={pickupAddress}
                  maxLength={300}
                  onChange={(event) => setPickupAddress(event.target.value)}
                  placeholder="Studio address or another collection point"
                />
              </Field>
            </div>
          )}

          <div className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-[0.6rem] font-medium uppercase tracking-[0.16em] text-ink">
                Choose a {fulfilment === 'DELIVERY' ? 'delivery' : 'pickup'} date
              </h4>
              <p className="text-[0.65rem] text-muted">
                {availability.loading ? 'Checking live seats…' : 'Live free seats'}
              </p>
            </div>

            {availability.error ? (
              <p className="mt-3 rounded-sm border border-warning/30 bg-warning/5 px-3 py-2 text-[0.74rem] text-ink">
                {availability.error}
              </p>
            ) : null}
            {availability.delivery?.serviceable && availability.delivery.zone ? (
              <p className="mt-3 text-[0.7rem] text-muted">
                Delivering to {availability.delivery.zone.area} · fee{' '}
                {availability.delivery.zone.feePaise
                  ? formatINR(availability.delivery.zone.feePaise)
                  : 'complimentary'}{' '}
                · minimum {formatINR(availability.delivery.zone.minOrderPaise)}
              </p>
            ) : null}
            {!availability.loading && !availability.error && availabilityDays.length === 0 ? (
              <p className="mt-3 rounded-sm border border-line/70 bg-sand/20 px-3 py-2 text-[0.74rem] text-muted">
                No {fulfilment === 'DELIVERY' ? 'delivery' : 'pickup'} dates are open right now.
              </p>
            ) : null}

            <div className="mt-3 flex w-full max-w-full gap-2 overflow-x-auto pb-2">
              {availabilityDays.map((day) => {
                const openSlots = day.slots.filter((slot) => slot.available).length
                const selected = date === day.date
                return (
                  <button
                    key={day.date}
                    type="button"
                    disabled={!day.available}
                    onClick={() => {
                      setDate(day.date)
                      setWindowId('')
                    }}
                    aria-pressed={selected}
                    className={`min-w-[6.6rem] shrink-0 rounded-md border px-3 py-3 text-left transition-colors ${
                      selected
                        ? 'border-ink bg-paper shadow-[inset_0_0_0_1px_var(--color-ink)]'
                        : 'border-line hover:border-ink/40'
                    } disabled:cursor-not-allowed disabled:opacity-45`}
                  >
                    <span className="block text-[0.66rem] text-muted">
                      {formatDay(fromISODate(day.date))}
                    </span>
                    <span className="mt-1 block text-[0.72rem] font-medium text-ink">
                      {openSlots > 0 ? `${openSlots} slots` : 'Full'}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="mt-5">
              <h4 className="text-[0.6rem] font-medium uppercase tracking-[0.16em] text-ink">
                Choose a {fulfilment === 'DELIVERY' ? 'delivery' : 'pickup'} window
              </h4>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                {(selectedDay?.slots ?? []).map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setWindowId(slot.id)}
                    aria-pressed={windowId === slot.id}
                    className={`rounded-md border px-3 py-3 text-left transition-colors ${
                      windowId === slot.id
                        ? 'border-ink bg-paper shadow-[inset_0_0_0_1px_var(--color-ink)]'
                        : 'border-line hover:border-ink/40'
                    } disabled:cursor-not-allowed disabled:opacity-45`}
                  >
                    <span className="block text-[0.8rem] font-medium text-ink">{slot.label}</span>
                    <span className="mt-1 block text-[0.64rem] text-muted">
                      {slot.available ? `${slot.left} left` : 'Fully booked'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {selectedDay ? (
              <p className="mt-4 text-[0.7rem] text-muted">
                Selected: <span className="font-medium text-ink">{formatLongDate(fromISODate(selectedDay.date))}</span>
                {selectedSlot ? ` · ${selectedSlot.label} · ${selectedSlot.left} seats free` : ''}
              </p>
            ) : null}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field
              label={fulfilment === 'DELIVERY' ? 'Delivery instructions' : 'Pickup instructions'}
              htmlFor="new-order-instructions"
            >
              <Input
                id="new-order-instructions"
                maxLength={300}
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
              />
            </Field>
            <Field label="Payment" htmlFor="new-order-payment">
              <Select
                id="new-order-payment"
                value={paymentChoice}
                onChange={(event) => setPaymentChoice(event.target.value)}
              >
                <option value="ADVANCE">Advance payment</option>
                <option value="FULL">Full payment</option>
              </Select>
            </Field>
          </div>
        </section>

        <Field
          label="Internal order notes"
          htmlFor="new-order-notes"
          hint="Visible to the studio team on the order."
        >
          <Textarea
            id="new-order-notes"
            rows={3}
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Called in during the morning rush; wants a call before delivery."
          />
        </Field>

        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  )
}
