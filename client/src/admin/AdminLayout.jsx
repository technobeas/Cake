import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  BookOpen,
  Cake,
  CakeSlice,
  CalendarDays,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Database,
  IndianRupee,
  Inbox,
  KeyRound,
  LayoutTemplate,
  Loader2,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldCheck,
  Star,
  Store,
  Ticket,
  Truck,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { cn } from '../design-system/utilities/cn'
import { getShopSlug, storefrontPath } from '../lib/tenant'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'
import { Toaster } from 'sonner'
import { connectKitchenRealtime } from './lib/kitchenRealtime'

export function AdminLayout() {
  const { status, user, shopMembership, can, hasFeature, plan, logout } = useAdminAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const notificationsEnabled = can('notifications.view')

  useEffect(() => {
    if (status !== 'authenticated' || !notificationsEnabled) return undefined
    let active = true

    const refresh = () => {
      adminApi
        .notificationSummary()
        .then((summary) => {
          if (active) setUnreadNotifications(Number(summary?.unread) || 0)
        })
        .catch(() => {})
    }

    refresh()
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    window.addEventListener('atelier:admin-notifications-changed', refresh)
    const disconnect = connectKitchenRealtime({
      onNotification: refresh,
    })

    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('atelier:admin-notifications-changed', refresh)
      disconnect()
    }
  }, [status, notificationsEnabled])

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
          Opening studio desk
        </div>
      </div>
    )
  }

  if (status !== 'authenticated') {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  }

  const groups = [
    {
      label: 'Service',
      items: [
        { to: '/admin/orders', label: 'Orders', icon: ClipboardList, show: can('orders.view') },
        {
          to: '/admin/calendar',
          label: 'Order calendar',
          icon: CalendarDays,
          show: can('orders.view'),
        },
        {
          to: '/admin/ready',
          label: 'Ready orders',
          icon: CheckCircle2,
          show: can('orders.view'),
        },
        { to: '/admin/kitchen', label: 'Kitchen', icon: ChefHat, show: can('kitchen.view') },
        {
          to: '/admin/notifications',
          label: 'Notifications',
          icon: Bell,
          show: notificationsEnabled,
        },
        {
          to: '/admin/messages',
          label: 'Messages',
          icon: Inbox,
          show: can('messages.view'),
        },
      ],
    },
    {
      label: 'Money',
      items: [
        {
          to: '/admin/payments',
          label: 'Payments',
          icon: IndianRupee,
          show: can('payments.view'),
        },
        {
          to: '/admin/reports',
          label: 'Reports',
          icon: BarChart3,
          show: can('reports.view'),
        },
        { to: '/admin/expenses', label: 'Expenses', icon: Wallet, show: can('expenses.view') },
        {
          to: '/admin/coupons',
          label: 'Coupons',
          icon: Ticket,
          show: can('coupons.view'),
          feature: 'coupons',
        },
      ],
    },
    {
      label: 'Studio',
      items: [
        { to: '/admin/catalogue', label: 'Catalogue', icon: CakeSlice, show: can('products.view') },
        {
          to: '/admin/storefront',
          label: 'Storefront',
          icon: LayoutTemplate,
          show: can('settings.manage'),
        },
        {
          to: '/admin/inventory',
          label: 'Inventory',
          icon: Package,
          show: can('inventory.view'),
          feature: 'inventory',
        },
        { to: '/admin/recipes', label: 'Recipes', icon: BookOpen, show: can('recipes.view') },
        {
          to: '/admin/custom-requests',
          label: 'Custom cakes',
          icon: CakeSlice,
          show: can('custom_cakes.view'),
          feature: 'custom_cake_requests',
        },
        { to: '/admin/pickup', label: 'Pickup', icon: CalendarDays, show: can('pickup.view') },
        { to: '/admin/delivery', label: 'Delivery', icon: Truck, show: can('delivery.view') },
        { to: '/admin/customers', label: 'Customers', icon: Users, show: can('customers.view') },
        {
          to: '/admin/loyalty',
          label: 'Loyalty',
          icon: Star,
          show: can('customers.view'),
          feature: 'loyalty',
        },
        { to: '/admin/birthdays', label: 'Birthdays', icon: Cake, show: can('birthdays.view') },
        {
          to: '/admin/settings',
          label: 'Settings',
          icon: Settings,
          show: can('settings.manage'),
        },
        {
          to: '/admin/backup',
          label: 'Backup & export',
          icon: Database,
          show: can('settings.manage'),
        },
      ],
    },
    {
      label: 'Team',
      items: [
        { to: '/admin/team', label: 'Team', icon: UserCog, show: can('staff.view') },
        { to: '/admin/sessions', label: 'Sessions', icon: KeyRound, show: true },
      ],
    },
  ]
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => item.show && (!item.feature || hasFeature(item.feature)),
      ),
    }))
    .filter((group) => group.items.length > 0)

  const activeLabel =
    groups.flatMap((group) => group.items).find((item) => item.to === location.pathname)?.label ??
    'Studio desk'

  return (
    <div className="min-h-screen bg-canvas">
      <Sidebar
        groups={groups}
        user={user}
        shopMembership={shopMembership}
        plan={plan}
        onSignOut={logout}
        className="fixed inset-y-0 left-0 z-40 hidden w-[16.5rem] lg:flex"
      />

      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
          />
          <div className="absolute inset-y-0 left-0 flex w-[17rem] max-w-[86vw] flex-col border-r border-line/70 bg-canvas shadow-lift">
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
              groups={groups}
              user={user}
              shopMembership={shopMembership}
              plan={plan}
              onSignOut={logout}
              className="flex min-h-0 flex-1"
              onNavigate={() => setMenuOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div className="lg:pl-[16.5rem]">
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
                  {shopMembership?.role?.replaceAll('_', ' ') || 'Bakery team'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {notificationsEnabled ? (
                <Link
                  to="/admin/notifications"
                  aria-label={
                    unreadNotifications
                      ? `Notifications, ${unreadNotifications} unread`
                      : 'Notifications'
                  }
                  className="relative flex size-9 items-center justify-center rounded-full border border-line text-ink transition-colors hover:border-ink hover:bg-sand/60"
                >
                  <Bell className="size-3.5" strokeWidth={1.7} />
                  {unreadNotifications > 0 ? (
                    <span
                      className="absolute -right-1 -top-1 flex min-w-[1.05rem] items-center justify-center rounded-full bg-brand px-1 text-[0.5rem] font-medium leading-[1.05rem] text-white"
                      aria-hidden="true"
                    >
                      {unreadNotifications > 9 ? '9+' : unreadNotifications}
                    </span>
                  ) : null}
                </Link>
              ) : null}
              <Link
                to={storefrontPath('/')}
                className="hidden items-center gap-2 rounded-full border border-line px-3.5 py-2 text-[0.6rem] font-medium uppercase tracking-[0.14em] text-muted transition-colors hover:border-ink hover:text-ink sm:inline-flex"
              >
                <Store className="size-3.5" strokeWidth={1.7} />
                Storefront
              </Link>
              <div className="hidden text-right sm:block">
                <p className="text-[0.74rem] font-medium text-ink">{user?.name || 'Studio team'}</p>
                <p className="mt-0.5 text-[0.56rem] uppercase tracking-[0.14em] text-muted">
                  {shopMembership?.role?.replaceAll('_', ' ') || 'Bakery team'}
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
      <Toaster
        position="top-right"
        gap={8}
        offset={24}
        duration={3400}
        visibleToasts={3}
        closeButton={false}
      />
    </div>
  )
}

function Sidebar({ groups, user, shopMembership, plan, onSignOut, className, onNavigate }) {
  const currentSlug = getShopSlug()
  const memberships = (user?.memberships ?? []).filter((item) => item.shop?.slug)

  return (
    <aside className={cn('flex-col border-r border-line/70 bg-canvas', className)}>
      <div className="px-6 pb-6 pt-7">
        <Link to={storefrontPath('/')} aria-label="The Cake Atelier storefront" className="flex items-baseline gap-2">
          <span className="font-display text-[1.7rem] leading-none tracking-[-0.025em] text-ink">
            atelier<span className="text-brand">.</span>
          </span>
          <span className="max-w-[9rem] truncate text-[0.46rem] font-medium uppercase tracking-[0.22em] text-muted">
            {shopMembership?.shop?.name || 'The Cake Atelier'}
          </span>
        </Link>
        <p className="mt-4 flex items-center gap-2 text-[0.56rem] font-medium uppercase tracking-[0.19em] text-brand">
          <ShieldCheck className="size-3.5" strokeWidth={1.7} />
          Studio desk
        </p>
      </div>

      <nav aria-label="Studio desk" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group.label} className="mb-5 last:mb-0">
            <p className="px-3 pb-2 text-[0.54rem] font-medium uppercase tracking-[0.2em] text-muted/70">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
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
          </div>
        ))}
      </nav>

      <div className="border-t border-line/70 px-4 py-4">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.72rem] font-medium text-brand">
            {(user?.name || 'ST')
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join('')}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.76rem] font-medium text-ink">{user?.name || 'Studio team'}</p>
            <p className="truncate text-[0.56rem] uppercase tracking-[0.13em] text-muted">
              {shopMembership?.role?.replaceAll('_', ' ') || 'Bakery team'}
            </p>
          </div>
        </div>
        {plan ? (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-sm border border-line/70 bg-sand/30 px-3 py-2">
            <span className="text-[0.54rem] uppercase tracking-[0.14em] text-muted">Plan</span>
            <span className="truncate text-[0.64rem] font-medium text-ink">{plan.name}</span>
          </div>
        ) : null}
        {memberships.length > 1 ? (
          <label className="mt-3 block">
            <span className="text-[0.54rem] uppercase tracking-[0.14em] text-muted">
              Switch bakery
            </span>
            <select
              value={currentSlug}
              onChange={(event) => {
                const slug = event.target.value
                if (slug && slug !== currentSlug) window.location.assign(`/admin/shop/${slug}`)
              }}
              className="mt-1 h-9 w-full rounded-sm border border-line bg-paper px-2 text-ink"
              aria-label="Switch bakery"
            >
              {memberships.map((item) => (
                <option key={item.shop.slug} value={item.shop.slug}>
                  {item.shop.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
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
