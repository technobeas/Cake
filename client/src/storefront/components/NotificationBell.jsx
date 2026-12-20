import { useEffect, useState } from 'react'
import { Link } from '../lib/router'
import { Bell } from 'lucide-react'
import { cn } from '../../design-system/utilities/cn'
import { useCustomerAuth } from '../lib/CustomerAuthContext'
import { customerApi } from '../lib/customerApi'

const iconButton =
  'relative flex size-10 items-center justify-center rounded-full text-ink transition-colors duration-200 hover:bg-sand/80 hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand'

export function NotificationBell() {
  const { status } = useCustomerAuth()
  const [count, setCount] = useState(0)
  const unread = status === 'authenticated' ? count : 0

  useEffect(() => {
    if (status !== 'authenticated') return undefined

    let active = true
    const refresh = () => {
      customerApi
        .notificationSummary()
        .then((summary) => {
          if (active) setCount(Number(summary?.unread) || 0)
        })
        .catch(() => {})
    }

    refresh()
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    window.addEventListener('atelier:notifications-changed', refresh)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('atelier:notifications-changed', refresh)
    }
  }, [status])

  if (status !== 'authenticated') return null

  return (
    <Link
      to="/account/notifications"
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      className={cn(iconButton)}
    >
      <Bell className="size-[1.15rem]" strokeWidth={1.5} />
      {unread > 0 ? (
        <span
          className="absolute right-0.5 top-0.5 flex min-w-[1.05rem] items-center justify-center rounded-full bg-brand px-1 text-[0.5rem] font-medium leading-[1.05rem] text-white"
          aria-hidden="true"
        >
          {unread > 9 ? '9+' : unread}
        </span>
      ) : null}
    </Link>
  )
}
