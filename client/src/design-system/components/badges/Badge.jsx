import { cn } from '../../utilities/cn'

const tones = {
  neutral: 'border-line/80 bg-paper/90 text-ink',
  ink: 'border-ink bg-ink text-canvas',
  brand: 'border-brand bg-brand text-white',
  champagne: 'border-champagne/60 bg-champagne/30 text-ink',
  sand: 'border-transparent bg-sand text-ink',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
  info: 'border-info/25 bg-info/10 text-info',
  outline: 'border-line bg-transparent text-muted',
}

export function Badge({ children, tone = 'neutral', className, dot = false }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1',
        'font-sans text-[0.6rem] font-medium uppercase leading-none tracking-[0.14em]',
        tones[tone] ?? tones.neutral,
        className,
      )}
    >
      {dot ? <span aria-hidden="true" className="size-1 rounded-full bg-current" /> : null}
      {children}
    </span>
  )
}
