import { Check } from 'lucide-react'
import { formatINR } from '../../utilities/money'
import { cn } from '../../utilities/cn'

export function OptionCard({
  label,
  meta,
  note,
  delta = 0,
  priceLabel,
  selected = false,
  onClick,
  disabled = false,
  className,
  showPrice = true,
  children,
}) {
  const suffix =
    priceLabel ?? (delta > 0 ? `+ ${formatINR(delta)}` : delta === 0 ? 'Included' : null)

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'group relative flex w-full items-center gap-3 rounded-md border px-3.5 py-3 text-left',
        'transition-[border-color,background-color,box-shadow] duration-200 ease-editorial',
        selected
          ? 'border-ink bg-paper shadow-[inset_0_0_0_1px_var(--color-ink)]'
          : 'border-line bg-transparent hover:border-ink/40 hover:bg-paper/60',
        disabled && 'cursor-not-allowed opacity-45 hover:border-line hover:bg-transparent',
        className,
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-[0.84rem] font-medium text-ink">{label}</span>
          {showPrice && suffix ? (
            <span
              className={cn(
                'shrink-0 text-[0.68rem] tabular-nums',
                delta > 0 ? 'text-brand' : 'text-muted/75',
              )}
            >
              {suffix}
            </span>
          ) : null}
        </span>
        {meta ? <span className="mt-0.5 block text-[0.7rem] text-muted">{meta}</span> : null}
        {note ? <span className="mt-1 block text-[0.7rem] leading-snug text-muted/80">{note}</span> : null}
        {children}
      </span>

      <span
        aria-hidden="true"
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors',
          selected ? 'border-ink bg-ink text-canvas' : 'border-line bg-transparent text-transparent',
        )}
      >
        {selected ? <Check className="size-2.5" strokeWidth={3} /> : null}
      </span>
    </button>
  )
}
