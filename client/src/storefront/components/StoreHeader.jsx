import { Link, NavLink } from '../lib/router'
import { Menu, Search, ShoppingBag, UserRound } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useScrolled } from '../../design-system/hooks/useScrolled'
import { ScrollProgress } from '../../design-system/components/navigation/ScrollProgress'
import { cn } from '../../design-system/utilities/cn'
import { brand } from '../data/brand'
import { primaryNavigation } from '../data/navigation'
import { storefrontTheme } from '../data/theme'
import { selectCartCount, useCartStore } from '../store/cart'
import { useCustomerAuth } from '../lib/CustomerAuthContext'
import { useCatalog } from '../lib/CatalogContext'
import { useUIStore } from '../store/ui'
import { NotificationBell } from './NotificationBell'
import { InstallAppButton } from './InstallAppButton'

const iconButton =
  'relative flex size-10 items-center justify-center rounded-full text-ink transition-colors duration-200 hover:bg-sand/80 hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand'

export function StoreHeader() {
  const scrolled = useScrolled(20)
  const count = useCartStore(selectCartCount)
  const openCart = useCartStore((state) => state.openCart)
  const openSearch = useUIStore((state) => state.openSearch)
  const openMenu = useUIStore((state) => state.openMenu)
  const reduceMotion = useReducedMotion()
  const { status: customerStatus, customer } = useCustomerAuth()
  const { shop } = useCatalog()

  return (
    <header
      className={cn(
        'sticky top-0 z-50 border-b transition-[background-color,border-color,box-shadow] duration-300',
        scrolled
          ? 'border-line/70 bg-canvas/95 shadow-[0_18px_45px_-42px_rgba(50,30,32,0.7)] backdrop-blur-md'
          : 'border-transparent bg-canvas/85 backdrop-blur-sm',
      )}
    >
      <div
        className={cn(
          'container-editorial relative flex items-center justify-between transition-[height] duration-300 ease-editorial',
          scrolled ? 'h-16' : 'h-20 lg:h-[5.5rem]',
        )}
      >
        <button
          type="button"
          onClick={openMenu}
          aria-label="Open navigation menu"
          className={cn(iconButton, 'lg:hidden')}
        >
          <Menu className="size-5" strokeWidth={1.5} />
        </button>

        <Link
          to="/"
          aria-label={`${shop?.name || brand.name} home`}
          className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center leading-none lg:static lg:translate-x-0 lg:items-start"
        >
          <span className="font-display text-[1.8rem] leading-none tracking-[-0.025em] text-ink sm:text-[2rem]">
            atelier<span className="text-brand">.</span>
          </span>
          <span className="mt-1 hidden max-w-[12rem] truncate text-[0.44rem] font-medium uppercase tracking-[0.2em] text-muted sm:block">
            {shop?.name || brand.name}
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-9 lg:flex"
        >
          {primaryNavigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'nav-link py-2 text-[0.68rem] font-medium uppercase tracking-[0.18em] transition-colors duration-200',
                  isActive ? 'text-brand' : 'text-ink hover:text-brand',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-0.5 sm:gap-1.5">
          <InstallAppButton tone="header" className="mr-1 hidden md:inline-flex" />
          <button
            type="button"
            onClick={openSearch}
            aria-label="Search cakes"
            className={cn(iconButton, 'flex')}
          >
            <Search className="size-[1.15rem]" strokeWidth={1.5} />
          </button>

          <div className="max-sm:hidden">
            <NotificationBell />
          </div>

          <Link
            to="/account"
            aria-label={
              customerStatus === 'authenticated' ? `Your account, ${customer?.name}` : 'Your account'
            }
            className={cn(iconButton, 'flex max-sm:hidden')}
          >
            <UserRound className="size-[1.15rem]" strokeWidth={1.5} />
            {customerStatus === 'authenticated' ? (
              <span
                aria-hidden="true"
                className="absolute right-1 top-1 size-1.5 rounded-full bg-brand"
              />
            ) : null}
          </Link>

          <button
            type="button"
            onClick={openCart}
            aria-label={`Open bag${count > 0 ? `, ${count} ${count === 1 ? 'item' : 'items'}` : ', empty'}`}
            className={iconButton}
          >
            <ShoppingBag className="size-[1.15rem]" strokeWidth={1.5} />
            {count > 0 ? (
              <motion.span
                key={count}
                initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                className="absolute right-0.5 top-0.5 flex size-[1.05rem] items-center justify-center rounded-full bg-brand text-[0.52rem] font-medium leading-none text-white"
                aria-hidden="true"
              >
                {count}
              </motion.span>
            ) : null}
          </button>
        </div>
      </div>

      {storefrontTheme.appearance.scrollProgress ? <ScrollProgress /> : null}
    </header>
  )
}
