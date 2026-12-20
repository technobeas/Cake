import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CalendarClock } from 'lucide-react'
import { Button } from '../../design-system/components/buttons/Button'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Select } from '../../design-system/components/forms/Select'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { Notice } from '../../design-system/components/feedback/Notice'
import { Dialog } from '../../design-system/components/overlays/Dialog'
import { cn } from '../../design-system/utilities/cn'
import { formatDay, fromISODate } from '../../design-system/utilities/dates'
import { shopApi } from '../lib/api'

const EMPTY_ADDRESS = {
  line1: '',
  line2: '',
  area: '',
  landmark: '',
  city: '',
  state: '',
  pincode: '',
  instructions: '',
}

export function RescheduleRequestDialog({ open, onClose, order, phone, onRequested }) {
  const [fulfilment, setFulfilment] = useState(order?.fulfilment === 'delivery' ? 'DELIVERY' : 'PICKUP')
  const [days, setDays] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [date, setDate] = useState('')
  const [windowId, setWindowId] = useState('')
  const [address, setAddress] = useState({
    ...EMPTY_ADDRESS,
    ...(order?.delivery?.address ?? {}),
  })
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const selectedDay = useMemo(() => days.find((day) => (day.iso ?? day.date) === date), [days, date])
  const productIds = useMemo(
    () => [...new Set((order?.items ?? []).map((item) => item.productId).filter(Boolean))],
    [order?.items],
  )

  useEffect(() => {
    if (!open) return undefined
    let active = true
    setDays([])
    setDate('')
    setWindowId('')
    setLoadError('')

    if (fulfilment === 'PICKUP') {
      setLoading(true)
      shopApi
        .getPickupDays(14, productIds)
        .then((result) => {
          if (active) setDays(result ?? [])
        })
        .catch((loadFailure) => {
          if (active) setLoadError(loadFailure?.message || 'Pickup dates could not be loaded.')
        })
        .finally(() => {
          if (active) setLoading(false)
        })
      return () => {
        active = false
      }
    }

    const pincode = String(address.pincode ?? '')
    if (!/^\d{6}$/.test(pincode)) return () => { active = false }
    setLoading(true)
    shopApi
      .getDeliveryOptions(pincode, 14, productIds)
      .then((result) => {
        if (!active) return
        if (!result?.serviceable) {
          setLoadError(result?.message || 'We do not deliver to that PIN code yet.')
          return
        }
        setDays(result.days ?? [])
      })
      .catch((loadFailure) => {
        if (active) setLoadError(loadFailure?.message || 'Delivery dates could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, fulfilment, address.pincode, productIds])

  useEffect(() => {
    if (!selectedDay) return
    const iso = selectedDay.iso ?? selectedDay.date
    setDate(iso)
    const firstAvailable = (selectedDay.slots ?? []).find((slot) => slot.available)
    setWindowId(firstAvailable?.id ?? selectedDay.slots?.[0]?.id ?? '')
  }, [selectedDay])

  function chooseDate(iso) {
    setDate(iso)
    const day = days.find((entry) => (entry.iso ?? entry.date) === iso)
    const firstAvailable = (day?.slots ?? []).find((slot) => slot.available)
    setWindowId(firstAvailable?.id ?? day?.slots?.[0]?.id ?? '')
    if (error) setError('')
  }

  function reject(message) {
    setError(message)
    toast.error('Request not sent', { description: message })
    return false
  }

  function validate() {
    if (!date) return reject('Choose the new date you would like.')
    if (!windowId) return reject('Choose a pickup or delivery time window.')
    if (fulfilment === 'DELIVERY') {
      if (address.line1.trim().length < 5) return reject('Add the first line of the delivery address.')
      if (!address.area.trim()) return reject('Add the delivery area.')
      if (!address.city.trim()) return reject('Add the delivery city.')
      if (!address.state.trim()) return reject('Add the delivery state.')
      if (!/^\d{6}$/.test(String(address.pincode ?? ''))) {
        return reject('Enter a valid 6-digit PIN code.')
      }
    }
    return true
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!validate()) return
    setSubmitting(true)
    try {
      await shopApi.requestReschedule(order.code, {
        phone,
        fulfilment,
        date,
        windowId,
        ...(fulfilment === 'DELIVERY' ? { address } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      toast.success('Change request sent', {
        description: 'The studio will confirm your new date shortly.',
      })
      onRequested?.()
      onClose()
    } catch (submitError) {
      setError(submitError?.message || 'Your change request could not be sent.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={submitting ? () => {} : onClose}
      title="Request a date change"
      description="Ask the studio to move this order or switch between pickup and delivery. Nothing changes until they confirm."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="customer-reschedule-form"
            icon={CalendarClock}
            loading={submitting}
            disabled={submitting || loading}
          >
            Send request
          </Button>
        </div>
      }
    >
      <form id="customer-reschedule-form" onSubmit={submit} className="grid gap-4 px-5 py-5 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Collect or deliver" htmlFor="request-fulfilment">
            <Select
              id="request-fulfilment"
              value={fulfilment}
              onChange={(event) => setFulfilment(event.target.value)}
            >
              <option value="PICKUP">Pickup from the studio</option>
              <option value="DELIVERY">Deliver to my address</option>
            </Select>
          </Field>
          <Field
            label={fulfilment === 'DELIVERY' ? 'PIN code' : 'Preferred date'}
            htmlFor="request-pincode"
            required={fulfilment === 'DELIVERY'}
          >
            {fulfilment === 'DELIVERY' ? (
              <Input
                id="request-pincode"
                inputMode="numeric"
                maxLength={6}
                value={address.pincode}
                onChange={(event) =>
                  setAddress((current) => ({
                    ...current,
                    pincode: event.target.value.replace(/\D/g, ''),
                  }))
                }
                placeholder="560001"
              />
            ) : (
              <Input
                id="request-pincode"
                type="date"
                value={date}
                onChange={(event) => chooseDate(event.target.value)}
              />
            )}
          </Field>
        </div>

        {fulfilment === 'DELIVERY' ? (
          <div className="grid gap-3 rounded-sm border border-line/70 bg-canvas px-4 py-4 sm:grid-cols-2">
            <Field label="Address line 1" htmlFor="request-line1" required className="sm:col-span-2">
              <Input
                id="request-line1"
                value={address.line1}
                onChange={(event) => setAddress((c) => ({ ...c, line1: event.target.value }))}
                required
              />
            </Field>
            <Field label="Area" htmlFor="request-area" required>
              <Input
                id="request-area"
                value={address.area}
                onChange={(event) => setAddress((c) => ({ ...c, area: event.target.value }))}
                required
              />
            </Field>
            <Field label="City" htmlFor="request-city" required>
              <Input
                id="request-city"
                value={address.city}
                onChange={(event) => setAddress((c) => ({ ...c, city: event.target.value }))}
                required
              />
            </Field>
            <Field label="State" htmlFor="request-state" required>
              <Input
                id="request-state"
                value={address.state}
                onChange={(event) => setAddress((c) => ({ ...c, state: event.target.value }))}
                required
              />
            </Field>
            <Field label="Landmark" htmlFor="request-landmark" optional>
              <Input
                id="request-landmark"
                value={address.landmark ?? ''}
                onChange={(event) => setAddress((c) => ({ ...c, landmark: event.target.value }))}
              />
            </Field>
          </div>
        ) : null}

        {loading ? <p className="text-[0.75rem] text-muted">Loading available dates…</p> : null}
        {loadError ? <Notice tone="warning">{loadError}</Notice> : null}

        {!loading && days.length > 0 ? (
          <div>
            <p className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
              Choose a date
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {days.map((day) => {
                const iso = day.iso ?? day.date
                const selected = iso === date
                const free = day.slots?.filter((slot) => slot.available).length ?? 0
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => chooseDate(iso)}
                    aria-pressed={selected}
                    className={cn(
                      'min-w-0 rounded-md border px-2.5 py-2.5 text-left transition-colors',
                      selected ? 'border-ink bg-paper' : 'border-line hover:border-ink/40',
                      free === 0 && 'opacity-50',
                    )}
                  >
                    <span className="block text-[0.66rem] text-muted">
                      {formatDay(fromISODate(iso))}
                    </span>
                    <span className="mt-0.5 block truncate text-[0.7rem] font-medium text-ink">
                      {free} free
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {(selectedDay?.slots ?? []).map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  disabled={!slot.available}
                  onClick={() => setWindowId(slot.id)}
                  className={cn(
                    'rounded-full border px-3.5 py-2 text-[0.7rem] transition-colors',
                    windowId === slot.id
                      ? 'border-ink bg-ink text-canvas'
                      : 'border-line text-ink hover:border-ink/40',
                    !slot.available && 'cursor-not-allowed opacity-40',
                  )}
                >
                  {slot.label ?? slot.timeLabel}
                  {slot.timeLabel && slot.label ? ` · ${slot.timeLabel}` : ''}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <Field label="Note for the studio" htmlFor="request-note" optional>
          <Textarea
            id="request-note"
            rows={2}
            maxLength={300}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Why do you need a different date?"
          />
        </Field>

        {error ? (
          <Notice tone="warning" title="Request not sent">
            {error}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  )
}
