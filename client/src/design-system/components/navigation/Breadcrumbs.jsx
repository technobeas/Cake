import { Link, useLocation } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { cn } from '../../utilities/cn'
import { storefrontPath } from '../../../lib/tenant'

export function Breadcrumbs({ items = [], className }) {
  const { pathname } = useLocation()
  const inStorefront = pathname === '/' || pathname.startsWith('/shop/')
  const resolve = (to) => (inStorefront ? storefrontPath(to) : to)

  return (
    <nav aria-label="Breadcrumb" className={cn('text-[0.68rem] uppercase tracking-[0.14em]', className)}>
      <ol className="flex flex-wrap items-center gap-1.5 text-muted">
        <li>
          <Link to={resolve('/')} className="transition-colors hover:text-ink">
            Home
          </Link>
        </li>
        {items.map((item, index) => {
          const isLast = index === items.length - 1
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-1.5">
              <ChevronRight aria-hidden="true" className="size-3 text-line" />
              {item.to && !isLast ? (
                <Link to={resolve(item.to)} className="transition-colors hover:text-ink">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={isLast ? 'page' : undefined} className={isLast ? 'text-ink' : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
