import { useId } from 'react'
import { cn } from '../../utilities/cn'

export function OptionGroup({ legend, number, hint, error, children, className, gridClassName }) {
  const id = useId()

  return (
    <div
      role="radiogroup"
      aria-labelledby={`${id}-legend`}
      aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
      className={cn('border-t border-line/60 pt-6', className)}
    >
      {legend ? (
        <div className="mb-3 flex items-baseline gap-2.5">
          {number ? (
            <span className="font-sans text-[0.65rem] tabular-nums tracking-[0.16em] text-brand">
              {number}
            </span>
          ) : null}
          <p id={`${id}-legend`} className="text-[0.7rem] font-medium uppercase tracking-[0.16em] text-ink">
            {legend}
          </p>
        </div>
      ) : null}

      {hint ? (
        <p id={`${id}-hint`} className="mb-3 text-[0.75rem] text-muted">
          {hint}
        </p>
      ) : null}

      <div className={cn('grid gap-2', gridClassName)}>{children}</div>

      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2 text-[0.75rem] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
