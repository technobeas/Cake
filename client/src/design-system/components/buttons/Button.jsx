import { Link, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { cn } from '../../utilities/cn'
import { storefrontPath } from '../../../lib/tenant'

const base = [
  'group/button relative inline-flex items-center justify-center gap-2.5 rounded-sm',
  'font-sans text-[0.72rem] font-medium uppercase tracking-[0.18em] leading-none',
  'transition-[background-color,color,border-color,transform,box-shadow] duration-200 ease-editorial',
  'disabled:pointer-events-none disabled:opacity-45',
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand',
].join(' ')

const variants = {
  primary:
    'bg-ink text-canvas border border-ink hover:bg-brand hover:border-brand hover:-translate-y-px',
  brand:
    'bg-brand text-white border border-brand hover:bg-ink hover:border-ink hover:-translate-y-px',
  outline:
    'border border-ink/25 bg-transparent text-ink hover:border-ink hover:bg-ink hover:text-canvas',
  danger:
    'bg-danger text-white border border-danger hover:bg-ink hover:border-ink hover:-translate-y-px',
  light:
    'border border-white/35 bg-transparent text-white hover:bg-white hover:text-ink',
  sand: 'border border-transparent bg-sand text-ink hover:bg-champagne/60',
  ghost: 'border border-transparent text-ink hover:bg-sand/70',
  link: 'rounded-none border-0 bg-transparent text-ink hover:text-brand px-0',
}

const sizes = {
  sm: 'h-9 px-4 text-[0.66rem] tracking-[0.16em]',
  md: 'h-11 px-6',
  lg: 'h-[3.25rem] px-8 text-[0.75rem] tracking-[0.19em]',
}

const linkSizes = {
  sm: 'h-9',
  md: 'h-11',
  lg: 'h-[3.25rem]',
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  to,
  href,
  className,
  loading = false,
  disabled = false,
  icon: Icon,
  trailingIcon: TrailingIcon,
  normalCase = false,
  type = 'button',
  ...props
}) {
  const { pathname } = useLocation()
  const inStorefront = pathname.startsWith('/shop/')
  const destination =
    inStorefront && typeof to === 'string' && to.startsWith('/') ? storefrontPath(to) : to

  const classes = cn(
    base,
    variants[variant],
    variant === 'link' ? linkSizes[size] : sizes[size],
    normalCase && 'normal-case tracking-normal text-sm',
    className,
  )

  const content = (
    <>
      {loading ? (
        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
      ) : Icon ? (
        <Icon aria-hidden="true" className="size-4" />
      ) : null}
      <span>{children}</span>
      {TrailingIcon ? (
        <TrailingIcon
          aria-hidden="true"
          className="size-4 transition-transform duration-200 ease-editorial group-hover/button:translate-x-0.5"
        />
      ) : null}
    </>
  )

  if (to) {
    return (
      <Link to={destination} className={classes} {...props}>
        {content}
      </Link>
    )
  }

  if (href) {
    return (
      <a href={href} className={classes} {...props}>
        {content}
      </a>
    )
  }

  return (
    <button type={type} className={classes} disabled={disabled || loading} {...props}>
      {content}
    </button>
  )
}

export const buttonStyles = (variant = 'primary', size = 'md', className) =>
  cn(base, variants[variant], variant === 'link' ? linkSizes[size] : sizes[size], className)
