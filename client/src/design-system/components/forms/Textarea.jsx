import { cn } from '../../utilities/cn'

export function Textarea({ className, invalid = false, rows = 4, ...props }) {
  return (
    <textarea
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(
        'w-full resize-y rounded-md border border-line bg-paper px-4 py-3 text-base leading-relaxed text-ink',
        'placeholder:text-muted/55 transition-colors duration-150',
        'hover:border-ink/30 focus:border-ink focus:outline-none focus:ring-2 focus:ring-brand/15',
        invalid && 'border-danger/70 focus:border-danger focus:ring-danger/15',
        className,
      )}
      {...props}
    />
  )
}
