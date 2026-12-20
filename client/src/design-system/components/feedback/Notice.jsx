import { Info, CheckCircle2, AlertTriangle } from 'lucide-react'
import { cn } from '../../utilities/cn'

const tones = {
  info: {
    wrap: 'border-info/20 bg-info/[0.06] text-info',
    icon: Info,
  },
  success: {
    wrap: 'border-success/20 bg-success/[0.07] text-success',
    icon: CheckCircle2,
  },
  warning: {
    wrap: 'border-warning/25 bg-warning/[0.07] text-warning',
    icon: AlertTriangle,
  },
  danger: {
    wrap: 'border-danger/25 bg-danger/[0.07] text-danger',
    icon: AlertTriangle,
  },
  neutral: {
    wrap: 'border-line bg-sand/35 text-muted',
    icon: Info,
  },
}

export function Notice({ tone = 'info', title, children, className, icon = true }) {
  const config = tones[tone] ?? tones.info
  const Icon = config.icon

  return (
    <div className={cn('flex gap-3 rounded-md border px-4 py-3.5 text-[0.78rem] leading-relaxed', config.wrap, className)}>
      {icon ? <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.7} /> : null}
      <div className="min-w-0">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        <div className={cn(title && 'mt-1', 'text-muted')}>{children}</div>
      </div>
    </div>
  )
}
