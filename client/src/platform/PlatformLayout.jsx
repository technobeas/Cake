import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Database,
  Globe2,
  History,
  Layers,
  LayoutDashboard,
  Receipt,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  Store,
  Users,
  X,
} from 'lucide-react'
import { cn } from '../design-system/utilities/cn'
import { usePlatformAuth } from './PlatformAuthContext'

const NAV = [
  { to: '/platform', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/platform/shops', label: 'Bakeries', icon: Store },
  { to: '/platform/plans', label: 'Plans', icon: Layers },
  { to: '/platform/billing', label: 'Billing', icon: Receipt },
  { to: '/platform/backups', label: 'Backups', icon: Database },
  { to: '/platform/activity', label: 'Activity', icon: History },
  { to: '/platform/team', label: 'Team', icon: Users, ownerOnly: true },
]

export function PlatformLayout() {
  const { status, user, role, logout } = usePlatformAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.2em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Opening platform console
        </div>
      </div>
    )
  }

  if (status !== 'authenticated') {
    return <Navigate to="/platform/login" replace state={{ from: location.pathname }} />
  }

  const visibleNav = NAV.filter((item) => !item.ownerOnly || role === 'OWNER')
  const activeLabel =
    visibleNav.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    )?.label ?? 'Platform'

  return (
    <div className="min-h-screen bg-canvas">
      <Sidebar
        user={user}
        role={role}
        nav={visibleNav}
        onSignOut={logout}
        className="fixed inset-y-0 left-0 z-40 hidden w-[15.5rem] lg:flex"
      />

      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
          />
          <div className="absolute inset-y-0 left-0 flex w-[16.5rem] max-w-[86vw] flex-col border-r border-line/70 bg-canvas shadow-lift">
            <div className="flex items-center justify-between px-5 pb-2 pt-5">
              <span className="text-[0.58rem] font-medium uppercase tracking-[0.22em] text-muted">
                Menu
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close navigation"
                className="flex size-8 items-center justify-center rounded-full text-muted hover:bg-sand hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
            <Sidebar
              user={user}
              role={role}
              nav={visibleNav}
              onSignOut={logout}
              className="flex min-h-0 flex-1"
              onNavigate={() => setMenuOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div className="lg:pl-[15.5rem]">
        <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/95 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label="Open navigation"
                aria-expanded={menuOpen}
                className="flex size-9 items-center justify-center rounded-full border border-line text-ink transition-colors hover:border-ink lg:hidden"
              >
                <Menu className="size-4" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-[0.86rem] font-medium text-ink">{activeLabel}</p>
                <p className="mt-0.5 hidden text-[0.58rem] uppercase tracking-[0.16em] text-muted sm:block">
                  {role ? `${role} console` : 'Platform console'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <Link
                to="/"
                className="hidden items-center gap-2 rounded-full border border-line px-3.5 py-2 text-[0.6rem] font-medium uppercase tracking-[0.14em] text-muted transition-colors hover:border-ink hover:text-ink sm:inline-flex"
              >
                <Globe2 className="size-3.5" strokeWidth={1.7} />
                Storefront
              </Link>
              <div className="hidden text-right sm:block">
                <p className="text-[0.74rem] font-medium text-ink">{user?.name || 'Platform team'}</p>
                <p className="mt-0.5 text-[0.56rem] uppercase tracking-[0.14em] text-muted">
                  {role || 'Platform'}
                </p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="flex size-9 items-center justify-center rounded-full border border-line text-ink transition-colors hover:border-ink hover:bg-sand/60 sm:hidden"
                aria-label="Sign out"
              >
                <LogOut className="size-3.5" strokeWidth={1.7} />
              </button>
            </div>
          </div>
        </header>

        <main className="pb-16 pt-8 sm:pt-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function Sidebar({ user, role, nav = NAV, onSignOut, className, onNavigate }) {
  return (
    <aside className={cn('flex-col border-r border-line/70 bg-canvas', className)}>
      <div className="px-6 pb-6 pt-7">
        <Link to="/platform" aria-label="Atelier platform" className="flex items-baseline gap-2">
          <span className="font-display text-[1.7rem] leading-none tracking-[-0.025em] text-ink">
            atelier<span className="text-brand">.</span>
          </span>
          <span className="text-[0.46rem] font-medium uppercase tracking-[0.22em] text-muted">
            Platform
          </span>
        </Link>
        <p className="mt-4 flex items-center gap-2 text-[0.56rem] font-medium uppercase tracking-[0.19em] text-brand">
          <ShieldCheck className="size-3.5" strokeWidth={1.7} />
          Multi-bakery console
        </p>
      </div>

      <nav aria-label="Platform" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <p className="px-3 pb-2 text-[0.54rem] font-medium uppercase tracking-[0.2em] text-muted/70">
          Tenants
        </p>
        <ul className="space-y-0.5">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group flex h-10 items-center gap-3 rounded-sm px-3 text-[0.78rem] transition-colors',
                    isActive
                      ? 'bg-ink font-medium text-canvas'
                      : 'text-ink/75 hover:bg-sand/70 hover:text-ink',
                  )
                }
              >
                <Icon className="size-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-line/70 px-4 py-4">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.72rem] font-medium text-brand">
            {(user?.name || 'PL')
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join('')}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.76rem] font-medium text-ink">{user?.name || 'Platform team'}</p>
            <p className="truncate text-[0.56rem] uppercase tracking-[0.13em] text-muted">
              {role || 'Platform'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 flex w-full items-center gap-2 rounded-sm border border-line px-3 py-2 text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink transition-colors hover:border-ink hover:bg-sand/60"
        >
          <LogOut className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
          Sign out
        </button>
      </div>
    </aside>
  )
}
