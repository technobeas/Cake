import { cn } from '../../utilities/cn'

const tones = {
  canvas: 'bg-transparent text-ink',
  sand: 'bg-sand/55 text-ink',
  paper: 'bg-paper text-ink',
  ink: 'bg-ink text-canvas',
  brand: 'bg-brand text-white',
}

const spacing = {
  none: '',
  compact: 'py-[clamp(2.5rem,5vw,4rem)]',
  normal: 'py-[clamp(3.5rem,8vw,7rem)]',
  spacious: 'py-[clamp(4.5rem,10vw,9rem)]',
}

export function Section({
  as: Tag = 'section',
  tone = 'canvas',
  gap = 'normal',
  className,
  children,
  ...props
}) {
  return (
    <Tag className={cn(tones[tone] ?? tones.canvas, spacing[gap], className)} {...props}>
      {children}
    </Tag>
  )
}
