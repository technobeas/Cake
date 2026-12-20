import { ChevronDown } from 'lucide-react'
import { cn } from '../../utilities/cn'

export function Select({ className, children, ...props }) {
  return (
    <span className="relative block">
      <select
        className={cn(
          'h-12 w-full appearance-none rounded-md border border-line bg-paper pl-4 pr-10 text-base text-ink',
          'transition-colors duration-150 hover:border-ink/30 focus:border-ink focus:outline-none focus:ring-2 focus:ring-brand/15',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
      />
    </span>
  )
}
