import { useCallback, useEffect, useState } from 'react'
import {
  Inbox,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { formatLongDate, relativeTime } from '../design-system/utilities/dates'
import { toast } from 'sonner'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const STATUS_META = {
  NEW: { label: 'New', tone: 'warning' },
  READ: { label: 'Read', tone: 'info' },
  REPLIED: { label: 'Replied', tone: 'success' },
  ARCHIVED: { label: 'Archived', tone: 'neutral' },
}

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'NEW', label: 'New' },
  { key: 'READ', label: 'Read' },
  { key: 'REPLIED', label: 'Replied' },
  { key: 'ARCHIVED', label: 'Archived' },
]

function whatsappLink(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  const number = digits.length === 10 ? `91${digits}` : digits
  return number ? `https://wa.me/${number}` : null
}

function MessageCard({ item, canManage, onUpdated }) {
  const [note, setNote] = useState(item.adminNote || '')
  const [saving, setSaving] = useState(false)
  const meta = STATUS_META[item.status] ?? STATUS_META.NEW
  const waHref = whatsappLink(item.phone)

  async function save(patch, successMessage) {
    setSaving(true)
    try {
      const updated = await adminApi.updateContactMessage(item.id, patch)
      onUpdated(updated)
      toast.success(successMessage)
    } catch (error) {
      toast.error(error?.message || 'The note could not be updated.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="rounded-md border border-line/75 bg-paper p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            <span className="text-[0.64rem] uppercase tracking-[0.12em] text-muted">
              {relativeTime(item.createdAt)}
            </span>
          </div>
          <h2 className="mt-2 font-display text-2xl text-ink">{item.name}</h2>
          <p className="mt-1 text-[0.68rem] text-muted">{formatLongDate(new Date(item.createdAt))}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`tel:${item.phone}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[0.62rem] uppercase tracking-[0.1em] text-ink hover:border-ink"
          >
            <Phone className="size-3.5" /> {item.phone}
          </a>
          {waHref ? (
            <a
              href={waHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[0.62rem] uppercase tracking-[0.1em] text-ink hover:border-ink"
            >
              <MessageCircle className="size-3.5" /> WhatsApp
            </a>
          ) : null}
          {item.email ? (
            <a
              href={`mailto:${item.email}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[0.62rem] uppercase tracking-[0.1em] text-ink hover:border-ink"
            >
              <Mail className="size-3.5" /> Email
            </a>
          ) : null}
        </div>
      </div>

      <p className="mt-5 whitespace-pre-line border-l-2 border-line pl-4 text-[0.88rem] leading-relaxed text-ink/80">
        {item.message}
      </p>

      <div className="mt-5 grid gap-3 border-t border-line/60 pt-4 lg:grid-cols-[12rem_1fr_auto] lg:items-end">
        <Field label="Status" htmlFor={`message-status-${item.id}`}>
          <Select
            id={`message-status-${item.id}`}
            value={item.status}
            disabled={!canManage || saving}
            onChange={(event) => save({ status: event.target.value }, 'Note status updated.')}
          >
            <option value="NEW">New</option>
            <option value="READ">Read</option>
            <option value="REPLIED">Replied</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
        </Field>
        <Field label="Internal note" htmlFor={`message-note-${item.id}`}>
          <Textarea
            id={`message-note-${item.id}`}
            rows={2}
            maxLength={2000}
            value={note}
            disabled={!canManage || saving}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What did we agree, and what should the team know?"
          />
        </Field>
        <Button
          size="sm"
          variant="outline"
          loading={saving}
          disabled={!canManage || saving}
          onClick={() => save({ adminNote: note }, 'Internal note saved.')}
        >
          Save note
        </Button>
      </div>
    </article>
  )
}

export function AdminMessagesPage() {
  const { can } = useAdminAuth()
  const canManage = can('messages.manage')
  const [messages, setMessages] = useState([])
  const [counts, setCounts] = useState({})
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listContactMessages({ status: status || undefined, q: q || undefined })
      setMessages(result.messages)
      setCounts(result.counts ?? {})
    } catch (loadError) {
      setError(loadError?.message || 'The studio inbox could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [status, q])

  useEffect(() => {
    load()
  }, [load])

  function submitSearch(event) {
    event.preventDefault()
    setQ(draft.trim())
  }

  return (
    <Container>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Eyebrow rule>Studio inbox</Eyebrow>
          <h1 className="mt-4 font-display text-[2.6rem] leading-none tracking-[-0.03em] text-ink sm:text-5xl">
            Messages
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-relaxed text-muted">
            Notes sent from the storefront contact form. Reply by phone, WhatsApp or email, then
            keep an internal note for the team.
          </p>
        </div>
        <Button variant="outline" size="sm" icon={RefreshCw} loading={loading} onClick={load}>
          Refresh
        </Button>
      </div>

      <div className="mt-8 flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <button
            key={filter.key || 'all'}
            type="button"
            onClick={() => setStatus(filter.key)}
            className={`rounded-full border px-3.5 py-2 text-[0.62rem] font-medium uppercase tracking-[0.13em] transition-colors ${
              status === filter.key
                ? 'border-ink bg-ink text-canvas'
                : 'border-line bg-paper text-muted hover:border-ink hover:text-ink'
            }`}
          >
            {filter.label}
            <span className="ml-2 tabular-nums opacity-70">
              {counts[filter.key || 'ALL'] ?? 0}
            </span>
          </button>
        ))}
      </div>

      <form onSubmit={submitSearch} className="mt-5 flex flex-wrap items-end gap-3">
        <Field label="Search notes" htmlFor="message-search" className="min-w-[16rem] flex-1">
          <span className="relative block">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              id="message-search"
              type="search"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Name, phone, email or message"
              className="pl-10"
            />
          </span>
        </Field>
        <Button type="submit" variant="outline" size="sm">
          Search
        </Button>
      </form>

      {error ? (
        <Notice tone="warning" className="mt-6" title="Inbox unavailable">
          {error}
        </Notice>
      ) : null}

      {loading ? (
        <p className="mt-10 text-[0.72rem] uppercase tracking-[0.16em] text-muted">Loading notes…</p>
      ) : messages.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="The inbox is clear"
          description={
            q || status
              ? 'No notes match this filter yet.'
              : 'Notes sent from the storefront contact form will appear here.'
          }
          className="mt-10 rounded-md border border-line/75 bg-paper"
        />
      ) : (
        <div className="mt-6 grid gap-4 pb-16">
          {messages.map((item) => (
            <MessageCard
              key={item.id}
              item={item}
              canManage={canManage}
              onUpdated={load}
            />
          ))}
        </div>
      )}
    </Container>
  )
}
