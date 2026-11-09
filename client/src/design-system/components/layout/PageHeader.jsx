import { Container } from './Container'
import { Eyebrow } from '../typography/Eyebrow'
import { Ornament } from './Ornament'
import { cn } from '../../utilities/cn'

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  align = 'left',
  className,
  children,
}) {
  return (
    <header className={cn('border-b border-line/60 pb-[clamp(2.5rem,5vw,4rem)]', className)}>
      <Container>
        <div
          className={cn(
            'flex flex-col gap-6 pt-[clamp(2.5rem,5vw,4rem)]',
            align === 'center' ? 'items-center text-center' : 'sm:flex-row sm:items-end sm:justify-between',
          )}
        >
          <div className={cn('max-w-3xl', align === 'center' && 'mx-auto')}>
            {eyebrow ? (
              <Eyebrow rule className="mb-5">
                {eyebrow}
              </Eyebrow>
            ) : null}
            <h1 className="text-page font-display font-normal text-ink">{title}</h1>
            {description ? (
              <p className="mt-5 max-w-2xl text-[0.98rem] leading-relaxed text-muted">{description}</p>
            ) : null}
            {children}
          </div>

          {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}

          {align === 'left' ? (
            <Ornament variant="flourish" size={16} className="mb-2 hidden shrink-0 lg:block" />
          ) : null}
        </div>
      </Container>
    </header>
  )
}
