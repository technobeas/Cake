import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { CakeSlice, ClipboardList, IndianRupee, Loader2, LogOut, ShieldCheck } from 'lucide-react'
import { cn } from '../design-system/utilities/cn'
import { Container } from '../design-system/components/layout/Container'
import { useAdminAuth } from './AdminAuthContext'

export function AdminLayout() {
  const { status, user, shopMembership, can, logout } = useAdminAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.2em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Opening studio desk
        </div>
      </div>
    )
  }

  if (status !== 'authenticated') {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  }

  const navigation = [
    { to: '/admin/orders', label: 'Orders', icon: ClipboardList, show: can('orders.view') },
    { to: '/admin/payments', label: 'Payments', icon: IndianRupee, show: can('payments.view') },
    {
      to: '/admin/custom-requests',
      label: 'Custom cakes',
      icon: CakeSlice,
      show: can('custom_cakes.view'),
    },
  ].filter((item) => item.show)

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/95 backdrop-blur-md">
        <Container className="flex h-20 items-center justify-between gap-5">
          <div className="flex items-center gap-5">
            <Link to="/" aria-label="The Cake Atelier storefront" className="flex items-baseline gap-2">
              <span className="font-display text-[1.8rem] leading-none tracking-[-0.025em] text-ink">
                atelier<span className="text-brand">.</span>
              </span>
              <span className="hidden text-[0.48rem] font-medium uppercase tracking-[0.24em] text-muted lg:block">
                The Cake Atelier
              </span>
            </Link>
            <span aria-hidden="true" className="hidden h-7 w-px bg-line lg:block" />
            <span className="hidden items-center gap-2 text-[0.62rem] font-medium uppercase tracking-[0.19em] text-brand lg:flex">
              <ShieldCheck className="size-3.5" strokeWidth={1.7} />
              Studio desk
            </span>
          </div>

          {navigation.length > 0 ? (
            <nav aria-label="Studio desk" className="hidden items-center gap-1 md:flex">
              {navigation.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex h-9 items-center gap-2 rounded-full px-4 text-[0.62rem] font-medium uppercase tracking-[0.16em] transition-colors',
                      isActive
                        ? 'bg-sand text-ink'
                        : 'text-muted hover:bg-sand/60 hover:text-ink',
                    )
                  }
                >
                  <Icon className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
                  {label}
                </NavLink>
              ))}
            </nav>
          ) : null}

          <div className="flex items-center gap-3 sm:gap-5">
            <div className="hidden text-right sm:block">
              <p className="text-[0.78rem] font-medium text-ink">{user?.name || 'Studio team'}</p>
              <p className="mt-0.5 text-[0.6rem] uppercase tracking-[0.15em] text-muted">
                {shopMembership?.role?.replaceAll('_', ' ') || 'Bakery team'}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-line px-4 text-[0.62rem] font-medium uppercase tracking-[0.16em] text-ink transition-colors hover:border-ink hover:bg-sand/60"
            >
              <LogOut className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
              Sign out
            </button>
          </div>
        </Container>

        {navigation.length > 0 ? (
          <Container className="flex gap-1 border-t border-line/55 py-2 md:hidden">
            {navigation.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    'inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[0.58rem] font-medium uppercase tracking-[0.14em] transition-colors',
                    isActive ? 'bg-sand text-ink' : 'text-muted hover:text-ink',
                  )
                }
              >
                <Icon className="size-3.5" strokeWidth={1.7} aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </Container>
        ) : null}
      </header>

      <main className="pb-16 pt-10 sm:pt-14">
        <Outlet />
      </main>
    </div>
  )
}
