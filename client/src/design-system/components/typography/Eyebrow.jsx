import { cn } from '../../utilities/cn'

export function Eyebrow({ children, className, rule = false, tone = 'brand' }) {
  return (
    <p
      className={cn(
        'eyebrow inline-flex items-center gap-3',
        tone === 'brand' && 'text-brand',
        tone === 'muted' && 'text-muted',
        tone === 'light' && 'text-champagne',
        className,
      )}
    >
      {rule ? <span aria-hidden="true" className="h-px w-7 bg-current opacity-60" /> : null}
      <span>{children}</span>
    </p>
  )
}
