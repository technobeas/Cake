import { Check, X } from 'lucide-react'
import { orderStatusMeta, orderTimeline } from '../lib/status'
import { relativeTime } from '../../design-system/utilities/dates'
import { cn } from '../../design-system/utilities/cn'

export function OrderTimeline({ order }) {
  if (order.status === 'CANCELLED') {
    return (
      <div className="flex items-start gap-3 rounded-md border border-danger/25 bg-danger/[0.06] p-4">
        <X className="mt-0.5 size-4 shrink-0 text-danger" />
        <div>
          <p className="text-[0.82rem] font-medium text-ink">This order was cancelled.</p>
          <p className="mt-1 text-[0.75rem] text-muted">
            If you have questions about a refund, our refund policy and the studio team can help.
          </p>
        </div>
      </div>
    )
  }

  const currentIndex = orderTimeline.indexOf(order.status)
  const isComplete = order.status === 'COMPLETED'

  return (
    <ol className="mt-1">
      {orderTimeline.map((status, index) => {
        const meta = orderStatusMeta[status]
        const record = order.timeline?.find((entry) => entry.status === status)
        const complete = isComplete || index < currentIndex
        const active = !isComplete && index === currentIndex
        const last = index === orderTimeline.length - 1

        return (
          <li key={status} className="relative flex gap-3.5 pb-6 last:pb-0">
            {!last ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute bottom-0 left-[0.6875rem] top-6 w-px',
                  complete ? 'bg-brand/45' : 'bg-line',
                )}
              />
            ) : null}

            <span
              className={cn(
                'relative z-10 mt-0.5 flex size-[1.4rem] shrink-0 items-center justify-center rounded-full border text-[0.55rem] tabular-nums',
                complete && 'border-brand bg-brand text-white',
                active && 'border-ink bg-ink text-canvas',
                !complete && !active && 'border-line bg-paper text-muted',
              )}
            >
              {complete ? <Check className="size-3" strokeWidth={3} /> : index + 1}
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <p
                  className={cn(
                    'text-[0.8rem] font-medium',
                    active ? 'text-ink' : complete ? 'text-ink/80' : 'text-muted/70',
                  )}
                >
                  {meta.label}
                </p>
                {record ? (
                  <span className="text-[0.62rem] text-muted/65">{relativeTime(record.at)}</span>
                ) : null}
              </div>
              {active ? (
                <p className="mt-1 max-w-sm text-[0.72rem] leading-relaxed text-muted">
                  {meta.description}
                </p>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
