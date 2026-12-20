import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, History, Loader2, Search } from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { formatShortDate, relativeTime } from '../design-system/utilities/dates'
import { platformApi } from './lib/platformApi'
import { actionLabel, formatPlatformDate } from './components/PlatformUi'

const PAGE_SIZE = 30
const ACTION_FILTERS = [
  { value: '', label: 'All platform actions' },
  { value: 'shop.created', label: 'Bakery created' },
  { value: 'shop.updated', label: 'Profile updated' },
  { value: 'shop.status_changed', label: 'Status changed' },
  { value: 'shop.domain_updated', label: 'Domains updated' },
  { value: 'shop.domain_verified', label: 'Domain verified' },
  { value: 'shop.plan_changed', label: 'Plan changed' },
  { value: 'shop.commission_changed', label: 'Commission changed' },
  { value: 'shop.entitlements_updated', label: 'Shop features changed' },
  { value: 'plan', label: 'All plan actions' },
  { value: 'billing', label: 'All billing actions' },
  { value: 'backup', label: 'All backup actions' },
  { value: 'platform_user', label: 'All platform team actions' },
  { value: 'platform_user.created', label: 'Team member added' },
  { value: 'platform_user.role_changed', label: 'Team role changed' },
  { value: 'platform_user.deactivated', label: 'Team member deactivated' },
]

function metadataSummary(metadata) {
  if (!metadata || typeof metadata !== 'object') return ''
  if (metadata.from && metadata.to) return `${metadata.from} → ${metadata.to}`
  if (Array.isArray(metadata.fields)) return metadata.fields.join(', ')
  if (metadata.customDomain) {
    return `${metadata.customDomain}${metadata.verified ? ' · verified' : ' · unverified'}`
  }
  if (metadata.slug) return `slug ${metadata.slug}`
  return ''
}

export function PlatformActivityPage() {
  const [activity, setActivity] = useState([])
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [filters, setFilters] = useState({ q: '', action: '' })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (nextFilters, nextPage) => {
    setLoading(true)
    setError('')
    try {
      const result = await platformApi.listActivity({
        q: nextFilters.q.trim() || undefined,
        action: nextFilters.action || undefined,
        page: nextPage,
        limit: PAGE_SIZE,
      })
      setActivity(result.activity)
      setMeta(result.meta ?? { page: nextPage, pages: 1, total: result.activity.length })
    } catch (loadError) {
      setError(loadError?.message || 'Platform activity could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => load(filters, page), filters.q ? 280 : 0)
    return () => clearTimeout(timer)
  }, [filters, page, load])

  const pages = Math.max(1, meta?.pages ?? 1)

  function updateFilters(patch) {
    setFilters((current) => ({ ...current, ...patch }))
    setPage(1)
  }

  return (
    <Container className="space-y-8">
      <header className="max-w-2xl border-b border-line/60 pb-8">
        <Eyebrow rule>Platform · Audit trail</Eyebrow>
        <h1 className="mt-5 font-display text-[2.2rem] leading-tight text-ink sm:text-[2.7rem]">
          Every platform action
        </h1>
        <p className="mt-3 text-[0.88rem] leading-relaxed text-muted">
          Bakery creations, status transitions and domain changes are appended here with the acting
          administrator, timestamp and request origin. Records are never edited.
        </p>
      </header>

      {error ? (
        <Notice tone="warning" title="Activity is unavailable">
          {error}
        </Notice>
      ) : null}

      <section className="rounded-md border border-line/70 bg-paper">
        <div className="flex flex-col gap-3 border-b border-line/60 p-4 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            />
            <Input
              type="search"
              value={filters.q}
              onChange={(event) => updateFilters({ q: event.target.value })}
              placeholder="Search action, bakery or administrator"
              aria-label="Search platform activity"
              className="h-10 pl-10 text-[0.82rem]"
            />
          </div>
          <Select
            aria-label="Filter by action"
            value={filters.action}
            onChange={(event) => updateFilters({ action: event.target.value })}
            className="h-10 text-[0.78rem] sm:ml-auto sm:w-60"
          >
            {ACTION_FILTERS.map((filter) => (
              <option key={filter.value} value={filter.value}>
                {filter.label}
              </option>
            ))}
          </Select>
        </div>

        {loading && activity.length === 0 ? (
          <div className="flex items-center justify-center gap-3 py-16 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Loading activity
          </div>
        ) : activity.length === 0 ? (
          <EmptyState
            icon={History}
            title={filters.q || filters.action ? 'No matching activity' : 'No platform activity yet'}
            description={
              filters.q || filters.action
                ? 'Try another search or action filter.'
                : 'Register or update a bakery and the audit trail will start here.'
            }
          />
        ) : (
          <ol className="divide-y divide-line/45">
            {activity.map((entry) => (
              <li key={entry.id} className="flex gap-4 px-4 py-4 sm:px-5">
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <p className="text-[0.82rem] font-medium text-ink">{actionLabel(entry.action)}</p>
                    {entry.shop ? (
                      <Badge tone="outline">{entry.shop.name}</Badge>
                    ) : (
                      <Badge tone="neutral">No tenant</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-[0.7rem] leading-relaxed text-muted">
                    {metadataSummary(entry.metadata) || `${entry.entity}${entry.entityId ? ` · ${entry.entityId}` : ''}`}
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[0.64rem] text-muted/90">
                    <span>{entry.actor?.name || 'System'}</span>
                    {entry.actor?.email ? <span>· {entry.actor.email}</span> : null}
                    {entry.shop?.slug ? <span>· {entry.shop.slug}</span> : null}
                    {entry.ip ? <span className="font-mono">· {entry.ip}</span> : null}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <time
                    dateTime={entry.createdAt}
                    title={formatPlatformDate(entry.createdAt)}
                    className="text-[0.66rem] text-muted"
                  >
                    {relativeTime(entry.createdAt)}
                  </time>
                  <p className="mt-1 text-[0.62rem] text-muted/80">
                    {formatShortDate(new Date(entry.createdAt))}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-col gap-3 border-t border-line/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[0.68rem] text-muted">
            {meta?.total ?? activity.length} {(meta?.total ?? activity.length) === 1 ? 'entry' : 'entries'}
            {pages > 1 ? ` · page ${page} of ${pages}` : ''}
          </p>
          {pages > 1 ? (
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                icon={ChevronLeft}
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <Button
                variant="ghost"
                size="sm"
                trailingIcon={ChevronRight}
                disabled={page >= pages || loading}
                onClick={() => setPage((current) => Math.min(pages, current + 1))}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      </section>
    </Container>
  )
}
