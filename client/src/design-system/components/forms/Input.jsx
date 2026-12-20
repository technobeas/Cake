import { cn } from '../../utilities/cn'

export function Input({ className, invalid = false, ...props }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        'h-12 w-full rounded-md border border-line bg-paper px-4 text-base text-ink',
        'placeholder:text-muted/55 transition-colors duration-150',
        'hover:border-ink/30 focus:border-ink focus:outline-none focus:ring-2 focus:ring-brand/15',
        'disabled:cursor-not-allowed disabled:bg-sand/40 disabled:text-muted',
        invalid && 'border-danger/70 focus:border-danger focus:ring-danger/15',
        className,
      )}
      {...props}
    />
  )
}
