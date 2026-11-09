import { Minus, Plus } from 'lucide-react'
import { cn } from '../../utilities/cn'

export function QuantitySelector({
  value = 1,
  min = 1,
  max = 10,
  onChange,
  label = 'Quantity',
  className,
  size = 'md',
}) {
  const decrement = () => onChange?.(Math.max(min, value - 1))
  const increment = () => onChange?.(Math.min(max, value + 1))

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-md border border-line bg-paper',
        size === 'sm' ? 'h-9' : 'h-11',
        className,
      )}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        onClick={decrement}
        disabled={value <= min}
        aria-label={`Decrease ${label.toLowerCase()}`}
        className="flex h-full w-9 items-center justify-center text-muted transition-colors hover:text-ink disabled:opacity-30"
      >
        <Minus className="size-3.5" />
      </button>
      <span
        aria-live="polite"
        className={cn(
          'min-w-7 text-center text-sm tabular-nums text-ink',
          size === 'sm' && 'text-xs',
        )}
      >
        {value}
      </span>
      <button
        type="button"
        onClick={increment}
        disabled={value >= max}
        aria-label={`Increase ${label.toLowerCase()}`}
        className="flex h-full w-9 items-center justify-center text-muted transition-colors hover:text-ink disabled:opacity-30"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  )
}
