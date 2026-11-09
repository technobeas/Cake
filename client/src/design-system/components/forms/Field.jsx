import { cn } from '../../utilities/cn'

export function Field({ label, htmlFor, hint, error, required, optional, children, className, hintId, errorId }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {label ? (
        <div className="flex items-baseline justify-between gap-3">
          <label
            htmlFor={htmlFor}
            className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink"
          >
            {label}
            {required ? (
              <span aria-hidden="true" className="ml-1 text-brand">
                *
              </span>
            ) : null}
          </label>
          {optional ? <span className="text-[0.68rem] text-muted/70">Optional</span> : null}
        </div>
      ) : null}

      {children}

      {error ? (
        <p id={errorId} role="alert" className="text-[0.75rem] leading-snug text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[0.75rem] leading-snug text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
