import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from '../lib/router'
import {
  Bell,
  BellOff,
  CheckCheck,
  ChevronRight,
  Loader2,
  MailOpen,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Badge } from '../../design-system/components/badges/Badge'
import { Button } from '../../design-system/components/buttons/Button'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { useConfirm } from '../../design-system/components/feedback/ConfirmProvider'
import { Notice } from '../../design-system/components/feedback/Notice'
import { Toggle } from '../../design-system/components/forms/Toggle'
import { relativeTime } from '../../design-system/utilities/dates'
import { cn } from '../../design-system/utilities/cn'
import { useCustomerAuth } from '../lib/CustomerAuthContext'
import { disableBrowserPush, enableBrowserPush, pushSupport } from '../lib/push'
import { customerApi } from '../lib/customerApi'

const NOTIFICATION_PREFERENCES = [
  {
    key: 'orderUpdates',
    label: 'Order updates',
    hint: 'Received, confirmed, preparation, ready and completed.',
  },
  {
    key: 'paymentUpdates',
    label: 'Payment updates',
    hint: 'Approved, rejected and balance reminders.',
  },
  { key: 'offers', label: 'Offers & promotions', hint: 'Seasonal offers and coupon announcements.' },
  { key: 'birthdayOffers', label: 'Birthday offers', hint: 'A treat around your birthday.' },
  {
    key: 'bakeryUpdates',
    label: 'New products & studio news',
    hint: 'New cakes and general bakery updates.',
  },
]

function announceInboxChange() {
  window.dispatchEvent(new Event('atelier:notifications-changed'))
}

const TYPE_LABEL = {
  ORDER_RECEIVED: 'Order',
  PAYMENT_SUBMITTED: 'Payment',
  PAYMENT_APPROVED: 'Payment',
  PAYMENT_REJECTED: 'Payment',
  ORDER_CONFIRMED: 'Order',
  PREPARATION_STARTED: 'Kitchen',
  READY_FOR_PICKUP: 'Pickup',
  DELIVERY_UPDATE: 'Delivery',
  ORDER_COMPLETED: 'Order',
  ORDER_CANCELLED: 'Order',
  NEW_PRODUCT: 'New',
  SPECIAL_OFFER: 'Offer',
  COUPON_ANNOUNCEMENT: 'Coupon',
  BIRTHDAY_OFFER: 'Birthday',
  FESTIVAL_PROMOTION: 'Festival',
}

function PermissionLine({ permission }) {
  if (permission === 'granted') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[0.7rem] text-success">
        <span className="size-1.5 rounded-full bg-success" aria-hidden="true" /> Browser permission on
      </span>
    )
  }
  if (permission === 'denied') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[0.7rem] text-danger">
        <span className="size-1.5 rounded-full bg-danger" aria-hidden="true" /> Blocked in browser settings
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.7rem] text-muted">
      <span className="size-1.5 rounded-full bg-muted/60" aria-hidden="true" /> Permission not requested
    </span>
  )
}

function NotificationRow({ notification, onOpen, onClear }) {
  return (
    <li
      className={cn(
        'group relative flex items-start gap-3 border-b border-line/60 px-4 py-4 transition-colors last:border-0 sm:px-5',
        notification.isRead ? 'bg-paper' : 'bg-brand/[0.035]',
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(notification)}
        className="flex min-w-0 flex-1 items-start gap-3 text-left"
      >
        <span
          className={cn(
            'mt-1 flex size-8 shrink-0 items-center justify-center rounded-full border',
            notification.isRead
              ? 'border-line bg-sand/50 text-muted'
              : 'border-brand/20 bg-brand/10 text-brand',
          )}
          aria-hidden="true"
        >
          <Bell className="size-3.5" strokeWidth={1.7} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'text-[0.82rem]',
                notification.isRead ? 'font-normal text-ink/80' : 'font-medium text-ink',
              )}
            >
              {notification.title}
            </span>
            {!notification.isRead ? (
              <span className="size-1.5 rounded-full bg-brand" aria-label="Unread" />
            ) : null}
            <Badge tone="outline" className="ml-auto shrink-0">
              {TYPE_LABEL[notification.type] || 'Update'}
            </Badge>
          </span>
          <span className="mt-1 block text-[0.78rem] leading-relaxed text-muted">
            {notification.body}
          </span>
          <span className="mt-1.5 block text-[0.62rem] uppercase tracking-[0.14em] text-muted/75">
            {relativeTime(notification.createdAt)}
          </span>
        </span>
        {notification.link ? (
          <ChevronRight
            className="mt-1 size-4 shrink-0 text-muted/60 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        ) : null}
      </button>
      <button
        type="button"
        onClick={() => onClear(notification)}
        aria-label={`Clear ${notification.title}`}
        className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-muted/70 transition-colors hover:bg-sand hover:text-danger"
      >
        <Trash2 className="size-3.5" strokeWidth={1.7} />
      </button>
    </li>
  )
}

function SignedOutPanel() {
  return (
    <Container className="py-16">
      <div className="mx-auto max-w-md rounded-md border border-line/70 bg-paper p-8 text-center">
        <Bell className="mx-auto size-8 text-brand" strokeWidth={1.4} />
        <h2 className="mt-4 font-display text-2xl text-ink">Your notification inbox</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Sign in to see order, payment and studio updates in one place.
        </p>
        <Button to="/account" className="mt-6">
          Sign in
        </Button>
      </div>
    </Container>
  )
}

export function NotificationsPage() {
  const confirm = useConfirm()
  useDocumentMeta(
    'Notifications — The Cake Atelier',
    'Your order, payment and studio updates, plus notification preferences.',
  )

  const auth = useCustomerAuth()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState([])
  const [meta, setMeta] = useState(null)
  const [page, setPage] = useState(1)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busy, setBusy] = useState('')
  const [preferences, setPreferences] = useState(null)
  const [pushConfig, setPushConfig] = useState({ configured: false, publicKey: null })
  const [permission, setPermission] = useState(pushSupport().permission ?? 'default')

  const authenticated = auth.status === 'authenticated'

  const loadPage = useCallback(
    async (nextPage, { append = false } = {}) => {
      if (append) setLoadingMore(true)
      else setLoading(true)
      try {
        const result = await customerApi.listNotifications({
          page: nextPage,
          limit: 20,
          unread: unreadOnly,
        })
        setNotifications((current) =>
          append ? [...current, ...result.notifications] : result.notifications,
        )
        setMeta(result.meta)
        setPage(nextPage)
      } catch (error) {
        if (error.status !== 401) toast.error(error.message)
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [unreadOnly],
  )

  useEffect(() => {
    if (!authenticated) return
    loadPage(1)
    customerApi
      .getNotificationPreferences()
      .then((data) => {
        setPreferences(data.preferences)
        setPushConfig(data.push ?? { configured: false, publicKey: null })
      })
      .catch((error) => {
        if (error.status !== 401) toast.error(error.message)
      })
  }, [authenticated, loadPage])

  useEffect(() => {
    if (!authenticated) return undefined
    const onFocus = () => loadPage(1)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [authenticated, loadPage])

  async function updatePreference(key, value) {
    if (!preferences) return
    const previous = preferences
    setPreferences({ ...preferences, [key]: value })
    try {
      const result = await customerApi.updateNotificationPreferences({ [key]: value })
      if (result?.preferences) setPreferences(result.preferences)
    } catch (error) {
      setPreferences(previous)
      toast.error(error.message)
    }
  }

  async function togglePush() {
    if (!preferences) return
    setBusy('push')
    try {
      if (preferences.pushEnabled) {
        await disableBrowserPush()
        setPreferences({ ...preferences, pushEnabled: false })
        toast.success('Browser pop-ups paused. Your inbox still receives updates.')
      } else {
        const result = await enableBrowserPush()
        setPermission(pushSupport().permission ?? 'granted')
        if (result.preferences) setPreferences(result.preferences)
        else setPreferences({ ...preferences, pushEnabled: true })
        toast.success('Browser notifications are on for this device.')
      }
    } catch (error) {
      setPermission(pushSupport().permission ?? 'default')
      if (!preferences.pushEnabled) {
        setPreferences({ ...preferences, pushEnabled: false })
        // A failed subscribe must not leave the server thinking this device is
        // registered when no endpoint was stored.
        customerApi
          .updateNotificationPreferences({ pushEnabled: false })
          .catch(() => {})
      }
      toast.error(error.message)
    } finally {
      setBusy('')
    }
  }

  async function openNotification(notification) {
    if (!notification.isRead) {
      setNotifications((current) =>
        current.map((entry) =>
          entry.id === notification.id
            ? { ...entry, isRead: true, readAt: new Date().toISOString() }
            : entry,
        ),
      )
      customerApi.markNotificationRead(notification.id).catch(() => {})
      announceInboxChange()
      if (unreadOnly) {
        setNotifications((current) => current.filter((entry) => entry.id !== notification.id))
        setMeta((current) =>
          current
            ? {
                ...current,
                total: Math.max(0, current.total - 1),
                unread: Math.max(0, current.unread - 1),
              }
            : current,
        )
      }
    }
    if (notification.link) navigate(notification.link)
  }

  async function clearNotification(notification) {
    setNotifications((current) => current.filter((entry) => entry.id !== notification.id))
    setMeta((current) =>
      current
        ? {
            ...current,
            total: Math.max(0, current.total - 1),
            unread: notification.isRead ? current.unread : Math.max(0, current.unread - 1),
          }
        : current,
    )
    announceInboxChange()
    try {
      await customerApi.clearNotification(notification.id)
    } catch (error) {
      toast.error(error.message)
      loadPage(page)
    }
  }

  async function markAllRead() {
    setBusy('read')
    try {
      const updated = await customerApi.markAllNotificationsRead()
      setNotifications((current) =>
        unreadOnly ? [] : current.map((entry) => ({ ...entry, isRead: true })),
      )
      setMeta((current) =>
        current ? { ...current, unread: 0, ...(unreadOnly ? { total: 0 } : {}) } : current,
      )
      announceInboxChange()
      toast.success(updated ? `${updated} marked as read.` : 'Everything is already read.')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setBusy('')
    }
  }

  async function clearAll() {
    if (
      !(await confirm({
        title: 'Clear every notification?',
        description: 'Your full notification history will be removed. This cannot be undone.',
        confirmLabel: 'Clear inbox',
      }))
    )
      return
    setBusy('clear')
    try {
      const cleared = await customerApi.clearAllNotifications()
      setNotifications([])
      setMeta((current) => (current ? { ...current, total: 0, unread: 0 } : current))
      announceInboxChange()
      toast.success(cleared ? `${cleared} cleared from your history.` : 'Your inbox is already empty.')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setBusy('')
    }
  }

  if (auth.status === 'loading') {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <Loader2 className="size-5 animate-spin text-brand" aria-label="Loading" />
      </div>
    )
  }

  if (!authenticated) return <SignedOutPanel />

  const hasMore = meta ? meta.page * meta.limit < meta.total : false
  const support = pushSupport()
  const pushAvailable = pushConfig.configured && support.supported
  const pushActive = pushAvailable && Boolean(preferences?.pushEnabled)

  return (
    <div>
      <PageHeader
        eyebrow="Your inbox"
        title="Notifications"
        description="Order and payment updates from the last three days, plus the offers you have chosen to receive."
        actions={
          <Badge tone={meta?.unread ? 'brand' : 'champagne'} dot={Boolean(meta?.unread)}>
            {meta?.unread ? `${meta.unread} unread` : 'All caught up'}
          </Badge>
        }
      />

      <Container className="py-9">
        <div className="grid gap-9 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
          <section aria-label="Notification history">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-full border border-line bg-paper p-1">
                {[
                  { key: false, label: 'All' },
                  { key: true, label: 'Unread' },
                ].map((filter) => (
                  <button
                    key={String(filter.key)}
                    type="button"
                    aria-pressed={unreadOnly === filter.key}
                    onClick={() => setUnreadOnly(filter.key)}
                    className={cn(
                      'rounded-full px-4 py-1.5 text-[0.64rem] font-medium uppercase tracking-[0.14em] transition-colors',
                      unreadOnly === filter.key
                        ? 'bg-ink text-canvas'
                        : 'text-muted hover:text-ink',
                    )}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={markAllRead}
                  loading={busy === 'read'}
                  disabled={!meta?.unread}
                  icon={CheckCheck}
                >
                  Mark all read
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearAll}
                  loading={busy === 'clear'}
                  disabled={!notifications.length}
                  icon={Trash2}
                >
                  Clear all
                </Button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center rounded-md border border-line/70 bg-paper py-20">
                <Loader2 className="size-5 animate-spin text-brand" aria-label="Loading" />
              </div>
            ) : notifications.length === 0 ? (
              <EmptyState
                icon={unreadOnly ? CheckCheck : MailOpen}
                title={unreadOnly ? 'No unread notifications' : 'Your inbox is empty'}
                description={
                  unreadOnly
                    ? 'Everything has been read. Switch to All to revisit your history.'
                    : 'Order updates, payment news and studio offers will appear here.'
                }
              />
            ) : (
              <ul className="max-h-[min(70vh,42rem)] overflow-y-auto overscroll-contain rounded-md border border-line/70 bg-paper">
                {notifications.map((notification) => (
                  <NotificationRow
                    key={notification.id}
                    notification={notification}
                    onOpen={openNotification}
                    onClear={clearNotification}
                  />
                ))}
              </ul>
            )}

            <p className="mt-3 text-[0.66rem] text-muted/80">
              Only the last three days are kept in this inbox. Older updates stay on each order’s
              page.
            </p>

            {hasMore ? (
              <div className="mt-5 flex justify-center">
                <Button
                  variant="outline"
                  size="sm"
                  loading={loadingMore}
                  onClick={() => loadPage(page + 1, { append: true })}
                >
                  Load earlier notifications
                </Button>
              </div>
            ) : null}
          </section>

          <aside className="space-y-5">
            <div className="rounded-md border border-line/70 bg-paper p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
                    What to send
                  </p>
                  <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
                    Transactional updates stay separate from marketing.
                  </p>
                </div>
                {preferences?.pushEnabled ? (
                  <Bell className="size-4 shrink-0 text-brand" aria-hidden="true" />
                ) : (
                  <BellOff className="size-4 shrink-0 text-muted" aria-hidden="true" />
                )}
              </div>

              <ul className="mt-4 divide-y divide-line/60">
                {NOTIFICATION_PREFERENCES.map((entry) => (
                  <li key={entry.key} className="flex items-start justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="text-[0.78rem] font-medium text-ink">{entry.label}</p>
                      <p className="mt-0.5 text-[0.68rem] leading-snug text-muted">{entry.hint}</p>
                    </div>
                    <Toggle
                      checked={Boolean(preferences?.[entry.key])}
                      onChange={(value) => updatePreference(entry.key, value)}
                      label={entry.label}
                      disabled={!preferences}
                    />
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-md border border-line/70 bg-paper p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">
                    Browser pop-ups
                  </p>
                  <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">
                    A quick pop-up on this device when something changes. The inbox always works.
                  </p>
                </div>
                <Toggle
                  checked={pushActive}
                  onChange={togglePush}
                  label="Browser push notifications"
                  disabled={!preferences || busy === 'push' || !pushConfig.configured}
                />
              </div>

              <div className="mt-3">
                <PermissionLine permission={permission} />
              </div>

              {!pushConfig.configured ? (
                <Notice tone="neutral" className="mt-4">
                  Browser push is not configured on this studio yet. Your in-app inbox still receives
                  everything you choose above.
                </Notice>
              ) : !support.supported ? (
                <Notice tone="warning" className="mt-4">
                  This browser cannot receive push notifications
                  {support.reason === 'INSECURE' ? ' over an insecure connection.' : '.'}
                </Notice>
              ) : null}

              {pushActive ? (
                <div className="mt-4 space-y-3 border-t border-line/60 pt-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-[0.76rem] font-medium text-ink">Order & payment pop-ups</p>
                      <p className="mt-0.5 text-[0.66rem] text-muted">Transactional only.</p>
                    </div>
                    <Toggle
                      checked={Boolean(preferences.pushTransactional)}
                      onChange={(value) => updatePreference('pushTransactional', value)}
                      label="Order and payment pop-ups"
                    />
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-[0.76rem] font-medium text-ink">Offer pop-ups</p>
                      <p className="mt-0.5 text-[0.66rem] text-muted">
                        Only with your marketing choices on.
                      </p>
                    </div>
                    <Toggle
                      checked={Boolean(preferences.pushMarketing)}
                      onChange={(value) => updatePreference('pushMarketing', value)}
                      label="Marketing pop-ups"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <p className="px-1 text-[0.68rem] leading-relaxed text-muted">
              You can pause browser pop-ups without losing your inbox history. Clear removes items from
              your history; the studio still keeps the record it needs for orders and payments.
            </p>
          </aside>
        </div>
      </Container>
    </div>
  )
}
