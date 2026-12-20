import { useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../../design-system/components/buttons/Button'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Select } from '../../design-system/components/forms/Select'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { Notice } from '../../design-system/components/feedback/Notice'
import { Dialog } from '../../design-system/components/overlays/Dialog'
import { toISODate } from '../../design-system/utilities/dates'
import { adminApi } from '../lib/adminApi'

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

export function RescheduleDialog({ order, windows, onClose, onSaved }) {
  const isDelivery = order?.fulfilment === 'DELIVERY'
  const [fulfilment, setFulfilment] = useState(order?.fulfilment ?? 'PICKUP')
  const [date, setDate] = useState(order?.delivery?.date || order?.pickup?.date || toISODate(new Date()))
  const [windowId, setWindowId] = useState(
    (isDelivery ? order?.delivery?.window?.id : order?.pickup?.window?.id) ?? '',
  )
  const [address, setAddress] = useState({ ...EMPTY_ADDRESS, ...(order?.delivery?.address ?? {}) })
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [suggestions, setSuggestions] = useState([])

  const availableWindows =
    fulfilment === 'DELIVERY' ? windows.filter((window) => window.deliveryEnabled) : windows

  useEffect(() => {
    if (availableWindows.some((window) => window.id === windowId)) return
    setWindowId(availableWindows[0]?.id ?? '')
  }, [availableWindows, windowId])

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuggestions([])
    try {
      await adminApi.rescheduleOrder(order.code, {
        fulfilment,
        date,
        windowId,
        ...(fulfilment === 'DELIVERY' ? { address } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      onSaved(`${order.code} moved to ${date}.`)
    } catch (saveError) {
      const message = saveError?.message || 'The order could not be rescheduled.'
      const nextSuggestions = Array.isArray(saveError?.details?.suggestions)
        ? saveError.details.suggestions
        : []
      setError(message)
      setSuggestions(nextSuggestions)
      toast.error('That change could not be booked', {
        description: nextSuggestions.length
          ? `${message} ${nextSuggestions[0]}`
          : message,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      size="md"
      onClose={saving ? () => {} : onClose}
      title={`Reschedule ${order?.code ?? ''}`}
      description="Move the order to another date, or switch between pickup and delivery. Capacity is checked again."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="admin-reschedule-form"
            icon={CalendarClock}
            loading={saving}
            disabled={!windowId || !date}
          >
            Move order
          </Button>
        </div>
      }
    >
      <form id="admin-reschedule-form" onSubmit={submit} className="grid gap-4 px-6 py-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Fulfilment" htmlFor="reschedule-fulfilment">
            <Select
              id="reschedule-fulfilment"
              value={fulfilment}
              onChange={(event) => setFulfilment(event.target.value)}
            >
              <option value="PICKUP">Pickup</option>
              <option value="DELIVERY">Delivery</option>
            </Select>
          </Field>
          <Field label="Date" htmlFor="reschedule-date" required>
            <Input
              id="reschedule-date"
              type="date"
              value={date}
              min={toISODate(new Date())}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </Field>
          <Field label="Window" htmlFor="reschedule-window" required>
            <Select
              id="reschedule-window"
              value={windowId}
              onChange={(event) => setWindowId(event.target.value)}
              required
            >
              {availableWindows.map((window) => (
                <option key={window.id} value={window.id}>
                  {window.label} · {window.timeLabel}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {fulfilment === 'DELIVERY' ? (
          <div className="grid gap-4 rounded-sm border border-line/70 bg-canvas px-4 py-4 sm:grid-cols-2">
            <Field label="Address line 1" htmlFor="reschedule-line1" required className="sm:col-span-2">
              <Input
                id="reschedule-line1"
                value={address.line1}
                onChange={(event) => setAddress((c) => ({ ...c, line1: event.target.value }))}
                required
              />
            </Field>
            <Field label="Landmark" htmlFor="reschedule-landmark" optional>
              <Input
                id="reschedule-landmark"
                value={address.landmark ?? ''}
                onChange={(event) => setAddress((c) => ({ ...c, landmark: event.target.value }))}
              />
            </Field>
            <Field label="Area" htmlFor="reschedule-area" required>
              <Input
                id="reschedule-area"
                value={address.area}
                onChange={(event) => setAddress((c) => ({ ...c, area: event.target.value }))}
                required
              />
            </Field>
            <Field label="City" htmlFor="reschedule-city" required>
              <Input
                id="reschedule-city"
                value={address.city}
                onChange={(event) => setAddress((c) => ({ ...c, city: event.target.value }))}
                required
              />
            </Field>
            <Field label="State" htmlFor="reschedule-state" required>
              <Input
                id="reschedule-state"
                value={address.state}
                onChange={(event) => setAddress((c) => ({ ...c, state: event.target.value }))}
                required
              />
            </Field>
            <Field label="PIN code" htmlFor="reschedule-pincode" required>
              <Input
                id="reschedule-pincode"
                value={address.pincode}
                inputMode="numeric"
                maxLength={6}
                onChange={(event) =>
                  setAddress((c) => ({ ...c, pincode: event.target.value.replace(/\D/g, '') }))
                }
                required
              />
            </Field>
            <Field label="Delivery note" htmlFor="reschedule-instructions" optional className="sm:col-span-2">
              <Input
                id="reschedule-instructions"
                value={address.instructions ?? ''}
                onChange={(event) =>
                  setAddress((c) => ({ ...c, instructions: event.target.value }))
                }
              />
            </Field>
          </div>
        ) : null}

        <Field label="Customer note" htmlFor="reschedule-note" optional>
          <Textarea
            id="reschedule-note"
            rows={2}
            maxLength={300}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Tell the customer why this changed."
          />
        </Field>

        {error ? (
          <Notice tone="warning" title="Could not reschedule">
            <p>{error}</p>
            {suggestions.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[0.76rem]">
                {suggestions.map((suggestion) => (
                  <li key={suggestion}>{suggestion}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  )
}
