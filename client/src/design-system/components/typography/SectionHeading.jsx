import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { Eyebrow } from './Eyebrow'
import { cn } from '../../utilities/cn'
import { storefrontPath } from '../../../lib/tenant'

export function SectionHeading({
  eyebrow,
  title,
  description,
  link,
  linkLabel = 'View all',
  align = 'left',
  tone = 'dark',
  className,
  titleClassName,
  children,
}) {
  const { pathname } = useLocation()
  const inStorefront = pathname === '/' || pathname.startsWith('/shop/')
  return (
    <div
      className={cn(
        'flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between',
        align === 'center' && 'sm:flex-col sm:items-center sm:text-center',
        className,
      )}
    >
      <div className={cn('max-w-2xl', align === 'center' && 'mx-auto')}>
        {eyebrow ? (
          <Eyebrow rule tone={tone === 'light' ? 'light' : 'brand'} className="mb-4">
            {eyebrow}
          </Eyebrow>
        ) : null}
        <h2
          className={cn(
            'text-section font-display font-normal',
            tone === 'light' ? 'text-canvas' : 'text-ink',
            titleClassName,
          )}
        >
          {title}
        </h2>
        {description ? (
          <p
            className={cn(
              'mt-4 max-w-xl text-[0.95rem] leading-relaxed',
              tone === 'light' ? 'text-canvas/65' : 'text-muted',
              align === 'center' && 'mx-auto',
            )}
          >
            {description}
          </p>
        ) : null}
      </div>

      {link ? (
        <Link
          to={inStorefront ? storefrontPath(link) : link}
          className={cn(
            'group inline-flex shrink-0 items-center gap-2 text-[0.7rem] font-medium uppercase tracking-[0.18em]',
            tone === 'light' ? 'text-canvas hover:text-champagne' : 'text-ink hover:text-brand',
          )}
        >
          <span className="link-underline">{linkLabel}</span>
          <ArrowUpRight
            aria-hidden="true"
            className="size-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          />
        </Link>
      ) : null}

      {children}
    </div>
  )
}
