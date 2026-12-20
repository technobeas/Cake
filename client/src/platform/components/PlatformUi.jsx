import { Badge } from '../../design-system/components/badges/Badge'
import { cn } from '../../design-system/utilities/cn'

export const SHOP_STATUS_META = {
  ACTIVE: { label: 'Active', tone: 'success' },
  TRIAL: { label: 'Trial', tone: 'info' },
  PENDING: { label: 'Pending', tone: 'warning' },
  SUSPENDED: { label: 'Suspended', tone: 'danger' },
  EXPIRED: { label: 'Expired', tone: 'outline' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
}

export const SHOP_STATUS_OPTIONS = Object.entries(SHOP_STATUS_META).map(([value, meta]) => ({
  value,
  label: meta.label,
}))

export function ShopStatusBadge({ status }) {
  const meta = SHOP_STATUS_META[status] ?? { label: status, tone: 'neutral' }
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  )
}

export function Th({ children, className }) {
  return (
    <th
      scope="col"
      className={cn(
        'px-4 py-3 text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted',
        className,
      )}
    >
      {children}
    </th>
  )
}

export function Stat({ label, value, hint, tone = 'ink' }) {
  return (
    <div className="rounded-md border border-line/70 bg-paper px-4 py-4">
      <dt className="text-[0.56rem] font-medium uppercase tracking-[0.16em] text-muted">{label}</dt>
      <dd
        className={cn(
          'mt-2 font-display text-2xl leading-none tabular-nums',
          tone === 'success'
            ? 'text-success'
            : tone === 'warning'
              ? 'text-warning'
              : tone === 'danger'
                ? 'text-danger'
                : tone === 'brand'
                  ? 'text-brand'
                  : 'text-ink',
        )}
      >
        {value}
      </dd>
      <dd className="mt-2 text-[0.64rem] leading-relaxed text-muted">{hint}</dd>
    </div>
  )
}

export function formatPlatformDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function actionLabel(action) {
  return String(action ?? '')
    .replaceAll('.', ' · ')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}
