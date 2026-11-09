import { Check } from 'lucide-react'
import { cn } from '../../utilities/cn'

export function Stepper({ steps, current = 0, onStepClick, className, tone = 'dark' }) {
  const total = steps.length

  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-center justify-between gap-4 sm:hidden">
        <p className="text-[0.68rem] uppercase tracking-[0.16em] text-muted">
          Step <span className="tabular-nums text-ink">{current + 1}</span> of {total}
        </p>
        <p className="text-[0.68rem] uppercase tracking-[0.16em] text-ink">{steps[current]?.short ?? steps[current]?.label}</p>
      </div>
      <div className="mt-2 h-px w-full bg-line sm:hidden">
        <div
          className="h-px bg-brand transition-[width] duration-300"
          style={{ width: `${((current + 1) / total) * 100}%` }}
        />
      </div>

      <ol className="hidden items-start gap-1 sm:flex">
        {steps.map((step, index) => {
          const complete = index < current
          const active = index === current
          const clickable = Boolean(onStepClick) && index < current

          return (
            <li key={step.label} className="flex flex-1 items-center gap-1 last:flex-none">
              <button
                type="button"
                onClick={() => clickable && onStepClick(index)}
                disabled={!clickable}
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'group flex items-center gap-2 rounded-sm px-1 py-1 text-left',
                  clickable ? 'cursor-pointer' : 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full border text-[0.6rem] tabular-nums transition-colors',
                    complete && 'border-brand bg-brand text-white',
                    active && 'border-ink bg-ink text-canvas',
                    !complete && !active && 'border-line bg-transparent text-muted',
                    tone === 'light' && !complete && !active && 'border-canvas/30 text-canvas/60',
                  )}
                >
                  {complete ? <Check className="size-3" strokeWidth={3} /> : index + 1}
                </span>
                <span
                  className={cn(
                    'hidden whitespace-nowrap text-[0.65rem] uppercase tracking-[0.12em] lg:block',
                    active ? 'text-ink' : 'text-muted',
                    tone === 'light' && (active ? 'text-canvas' : 'text-canvas/55'),
                  )}
                >
                  {step.short ?? step.label}
                </span>
              </button>
              {index < total - 1 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'mx-1 hidden h-px flex-1 sm:block',
                    index < current ? 'bg-brand/60' : 'bg-line',
                    tone === 'light' && (index < current ? 'bg-champagne/70' : 'bg-canvas/20'),
                  )}
                />
              ) : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
