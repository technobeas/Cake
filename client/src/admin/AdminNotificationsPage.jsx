import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  CheckCheck,
  ChevronRight,
  Loader2,
  Megaphone,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { useConfirm } from '../design-system/components/feedback/ConfirmProvider'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Toggle } from '../design-system/components/forms/Toggle'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { relativeTime } from '../design-system/utilities/dates'
import { cn } from '../design-system/utilities/cn'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'
import {
  currentAdminPushSubscription,
  disableAdminPush,
  enableAdminPush,
} from './lib/push'

const BROADCAST_TYPES = [
  { value: 'NEW_PRODUCT', label: 'New product' },
  { value: 'SPECIAL_OFFER', label: 'Special offer' },
  { value: 'COUPON_ANNOUNCEMENT', label: 'Coupon announcement' },
  { value: 'FESTIVAL_PROMOTION', label: 'Festival promotion' },
]

const TYPE_TONE = {
  NEW_ORDER: 'info',
  NEW_PAYMENT_PROOF: 'champagne',
  NEW_CUSTOM_REQUEST: 'warning',
  QUOTATION_APPROVED: 'success',
  CUSTOM_REQUEST_REVISION: 'warning',
  ORDER_CANCELLED: 'danger',
  LOW_STOCK: 'danger',
  BIRTHDAY_REMINDER: 'champagne',
}

function announceInboxChange() {
  window.dispatchEvent(new Event('atelier:admin-notifications-changed'))
}

const TYPE_LABEL = {
  NEW_ORDER: 'Order',
  NEW_PAYMENT_PROOF: 'Payment',
  NEW_CUSTOM_REQUEST: 'Custom cake',
  QUOTATION_APPROVED: 'Quote',
  CUSTOM_REQUEST_REVISION: 'Revision',
  ORDER_CANCELLED: 'Cancelled',
  LOW_STOCK: 'Stock',
  BIRTHDAY_REMINDER: 'Birthday',
}

function NotificationRow({ notification, onOpen, onClear }) {
  return (
    <li
      className={cn(
        'group flex items-start gap-3 border-b border-line/60 px-4 py-4 transition-colors last:border-0',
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
            'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border',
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
            <Badge tone={TYPE_TONE[notification.type] || 'outline'} className="ml-auto shrink-0">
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
        className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted/70 transition-colors hover:bg-sand hover:text-danger"
      >
        <Trash2 className="size-3.5" strokeWidth={1.7} />
      </button>
    </li>
  )
}

export function AdminNotificationsPage() {
  const { can } = useAdminAuth()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState([])
  const [meta, setMeta] = useState(null)
  const [page, setPage] = useState(1)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busy, setBusy] = useState('')
  const [form, setForm] = useState({
    type: 'SPECIAL_OFFER',
    title: '',
    body: '',
    couponCode: '',
    link: '/shop',
    attachCoupon: false,
    couponType: 'PERCENT',
    couponValue: '10',
    couponMinOrder: '',
    couponUsageLimit: '',
    couponDestination: 'ALL',
    couponDestinationId: '',
  })
  const [pushConfig, setPushConfig] = useState(null)
  const [adminPushOn, setAdminPushOn] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [couponOptions, setCouponOptions] = useState({ categories: [], products: [] })
  const canManageNotifications = can('notifications.manage')

  const load = useCallback(
    async (nextPage, { append = false, sync = false } = {}) => {
      if (append) setLoadingMore(true)
      else setLoading(true)
      try {
        const result = await adminApi.listNotifications({
          page: nextPage,
          limit: 20,
          unread: unreadOnly,
          sync,
        })
        setNotifications((current) =>
          append ? [...current, ...result.notifications] : result.notifications,
        )
        setMeta(result.meta)
        setPage(nextPage)
      } catch (error) {
        toast.error(error.message)
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [unreadOnly],
  )

  useEffect(() => {
    load(1, { sync: true })
  }, [load])

  useEffect(() => {
    if (!canManageNotifications) return
    let active = true
    adminApi
      .getPushConfiguration()
      .then((config) => {
        if (active) setPushConfig(config)
      })
      .catch(() => {
        if (active) setPushConfig({ configured: false, devices: 0, customers: 0 })
      })
    adminApi
      .getCouponOptions()
      .then((options) => {
        if (active) setCouponOptions(options)
      })
      .catch(() => {
        if (active) setCouponOptions({ categories: [], products: [] })
      })
    return () => {
      active = false
    }
  }, [canManageNotifications])

  useEffect(() => {
    if (!canManageNotifications) return
    let active = true
    currentAdminPushSubscription()
      .then((subscription) => {
        if (active) setAdminPushOn(Boolean(subscription))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [canManageNotifications])

  async function toggleAdminPush() {
    setPushBusy(true)
    try {
      if (adminPushOn) {
        await disableAdminPush()
        setAdminPushOn(false)
        toast.success('Browser alerts are off on this device.')
      } else {
        await enableAdminPush()
        setAdminPushOn(true)
        toast.success('This device will get studio alerts in the browser.')
      }
    } catch (error) {
      toast.error(error.message)
    } finally {
      setPushBusy(false)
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
      setMeta((current) =>
        current ? { ...current, unread: Math.max(0, current.unread - 1) } : current,
      )
      adminApi.markNotificationRead(notification.id).catch(() => {})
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
      await adminApi.clearNotification(notification.id)
    } catch (error) {
      toast.error(error.message)
      load(page)
    }
  }

  async function markAllRead() {
    setBusy('read')
    try {
      const updated = await adminApi.markAllNotificationsRead()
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
        title: 'Clear every studio notification?',
        description: 'The operational inbox will be emptied. This cannot be undone.',
        confirmLabel: 'Clear inbox',
      }))
    )
      return
    setBusy('clear')
    try {
      const cleared = await adminApi.clearAllNotifications()
      setNotifications([])
      setMeta((current) => (current ? { ...current, total: 0, unread: 0 } : current))
      announceInboxChange()
      toast.success(cleared ? `${cleared} cleared.` : 'The inbox is already empty.')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setBusy('')
    }
  }

  async function sendBroadcast(event) {
    event.preventDefault()
    setBusy('send')
    try {
      let couponCode = form.couponCode.trim().toUpperCase()
      let couponOffer = ''

      if (form.attachCoupon) {
        const value = Number(form.couponValue)
        if (!couponCode) {
          toast.error('Give the coupon a code customers can type at checkout.')
          return
        }
        if (!Number.isFinite(value) || value <= 0) {
          toast.error('Enter a discount value greater than zero.')
          return
        }
        if (form.couponType === 'PERCENT' && value > 90) {
          toast.error('A percentage coupon cannot exceed 90%.')
          return
        }
        if (
          form.couponDestination !== 'ALL' &&
          !form.couponDestinationId
        ) {
          toast.error('Choose the category or cake this coupon should apply to.')
          return
        }

        const destinationProduct =
          form.couponDestination === 'PRODUCT'
            ? couponOptions.products.find((product) => product.id === form.couponDestinationId)
            : null
        const destinationCategory =
          form.couponDestination === 'CATEGORY'
            ? couponOptions.categories.find((category) => category.id === form.couponDestinationId)
            : null

        couponOffer =
          form.couponType === 'PERCENT'
            ? `${value}% off${destinationProduct ? ` ${destinationProduct.name}` : destinationCategory ? ` ${destinationCategory.name}` : ''}`
            : `₹${value.toLocaleString('en-IN')} off${destinationProduct ? ` ${destinationProduct.name}` : destinationCategory ? ` ${destinationCategory.name}` : ''}`

        await adminApi.createCoupon({
          code: couponCode,
          label: form.title.trim(),
          description: `Sent with a studio broadcast: ${couponOffer}`,
          type: form.couponType,
          value: form.couponType === 'PERCENT' ? Math.round(value) : Math.round(value * 100),
          minOrderPaise: form.couponMinOrder ? Math.round(Number(form.couponMinOrder) * 100) : 0,
          maxDiscountPaise: null,
          usageLimit: form.couponUsageLimit ? Math.round(Number(form.couponUsageLimit)) : null,
          perCustomerLimit: 1,
          startsAt: null,
          endsAt: null,
          isActive: true,
          firstOrderOnly: false,
          newCustomerOnly: false,
          birthdayOnly: false,
          birthdayTemplate: false,
          eligibleProductIds: destinationProduct ? [destinationProduct.id] : [],
          eligibleCategoryIds: destinationCategory ? [destinationCategory.id] : [],
        })
      }

      let body = form.body.trim()
      if (couponCode && !body.toUpperCase().includes(couponCode)) {
        body = `${body} Use code ${couponCode}${couponOffer ? ` for ${couponOffer}` : ''}.`.slice(0, 240)
      }

      const result = await adminApi.broadcastNotification({
        type: form.type,
        title: form.title.trim(),
        body,
        ...(couponCode ? { couponCode } : {}),
        ...(form.link.trim() ? { link: form.link.trim() } : {}),
      })
      const pushNote = result.push?.configured
        ? result.push.sent
          ? ` ${result.push.sent} browser ${result.push.sent === 1 ? 'pop-up' : 'pop-ups'} delivered.`
          : ' No subscribed device was eligible for a pop-up.'
        : ' Browser push is not configured, so this went to in-app inboxes only.'
      toast.success(
        result.created
          ? `Sent to ${result.created} ${result.created === 1 ? 'customer' : 'customers'}.${pushNote}`
          : 'No customers matched that audience or consent yet.',
      )
      if (form.attachCoupon && result.created) {
        toast.message(`Coupon ${couponCode} is live.`, {
          description: couponOffer ? `${couponOffer} · per customer once.` : undefined,
        })
      }
      setForm((current) => ({
        ...current,
        title: '',
        body: '',
        couponCode: '',
        attachCoupon: false,
        couponDestinationId: '',
      }))
    } catch (error) {
      toast.error(error.message)
    } finally {
      setBusy('')
    }
  }

  const hasMore = meta ? meta.page * meta.limit < meta.total : false

  return (
    <div>
      <header className="border-b border-line/60 pb-8">
        <Container>
          <div className="flex flex-col gap-5 pt-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <Eyebrow rule className="mb-4">
                Studio desk
              </Eyebrow>
              <h1 className="font-display text-3xl text-ink sm:text-4xl">Notifications</h1>
              <p className="mt-3 max-w-2xl text-[0.9rem] leading-relaxed text-muted">
                Orders, payments, custom cakes, stock and birthdays in one operational inbox — plus
                offers for customers who have opted in.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={meta?.unread ? 'brand' : 'champagne'} dot={Boolean(meta?.unread)}>
                {meta?.unread ? `${meta.unread} unread` : 'All caught up'}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                icon={RefreshCw}
                loading={busy === 'refresh'}
                onClick={() => {
                  setBusy('refresh')
                  load(1, { sync: true }).finally(() => setBusy(''))
                }}
              >
                Refresh
              </Button>
            </div>
          </div>
        </Container>
      </header>

      <Container className="py-8">
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-10">
          <section aria-label="Studio notifications">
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
                      'rounded-full px-4 py-1.5 text-[0.62rem] font-medium uppercase tracking-[0.14em] transition-colors',
                      unreadOnly === filter.key && 'bg-ink text-canvas',
                      unreadOnly !== filter.key && 'text-muted hover:text-ink',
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
                  icon={CheckCheck}
                  loading={busy === 'read'}
                  disabled={!meta?.unread}
                  onClick={markAllRead}
                >
                  Mark all read
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  loading={busy === 'clear'}
                  disabled={!notifications.length}
                  onClick={clearAll}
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
                icon={Bell}
                title={unreadOnly ? 'No unread notifications' : 'The studio inbox is clear'}
                description={
                  unreadOnly
                    ? 'Switch to All to review what the team has already handled.'
                    : 'New orders, payment proofs, custom cake requests and low-stock alerts land here.'
                }
              />
            ) : (
              <ul className="max-h-[min(70vh,44rem)] overflow-y-auto overscroll-contain rounded-md border border-line/70 bg-paper">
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

            {hasMore ? (
              <div className="mt-5 flex justify-center">
                <Button
                  variant="outline"
                  size="sm"
                  loading={loadingMore}
                  onClick={() => load(page + 1, { append: true })}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </section>

          <aside>
            {canManageNotifications ? (
              <div className="mb-4 rounded-md border border-line/70 bg-paper p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Smartphone className="size-4 text-brand" strokeWidth={1.7} aria-hidden="true" />
                    <h2 className="text-[0.72rem] font-medium uppercase tracking-[0.16em] text-ink">
                      Alerts on this device
                    </h2>
                  </div>
                  <Toggle
                    checked={adminPushOn}
                    onChange={toggleAdminPush}
                    disabled={pushBusy || !pushConfig?.configured}
                    label="Enable studio browser alerts on this device"
                  />
                </div>
                <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">
                  Get a browser pop-up on this device for new orders, payment proofs, custom-cake
                  briefs, cancellations, low stock and birthday reminders. In-app alerts always
                  arrive here.
                </p>
                {!pushConfig?.configured ? (
                  <p className="mt-2 text-[0.68rem] leading-relaxed text-warning">
                    Add VAPID keys on the API to enable browser alerts.
                  </p>
                ) : null}
              </div>
            ) : null}
            {canManageNotifications ? (
              <form
                onSubmit={sendBroadcast}
                className="rounded-md border border-line/70 bg-paper p-5"
              >
                <div className="flex items-center gap-2">
                  <Megaphone className="size-4 text-brand" strokeWidth={1.7} aria-hidden="true" />
                  <h2 className="text-[0.72rem] font-medium uppercase tracking-[0.16em] text-ink">
                    Send an offer
                  </h2>
                </div>
                <p className="mt-2 text-[0.74rem] leading-relaxed text-muted">
                  Only customers with marketing consent and the matching preference receive this. It
                  appears in their inbox and as a browser pop-up only if they enabled offer pop-ups.
                </p>

                <div className="mt-4 rounded-sm border border-line/60 bg-canvas/40 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink">
                      Browser pop-ups
                    </p>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[0.54rem] font-medium uppercase tracking-[0.1em]',
                        pushConfig?.configured
                          ? 'bg-success/10 text-success'
                          : 'bg-warning/10 text-warning',
                      )}
                    >
                      {pushConfig?.configured ? 'Ready' : 'Not configured'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[0.68rem] leading-relaxed text-muted">
                    {pushConfig?.configured
                      ? `${pushConfig.devices ?? 0} subscribed ${pushConfig.devices === 1 ? 'device' : 'devices'} across ${pushConfig.customers ?? 0} ${pushConfig.customers === 1 ? 'customer' : 'customers'} · ${pushConfig.marketingDevices ?? 0} can receive offer pop-ups.`
                      : 'Add VAPID keys on the API to enable pop-ups. In-app inbox delivery still works.'}
                  </p>
                </div>

                <div className="mt-4 space-y-4">
                  <Field label="Kind" htmlFor="broadcast-type">
                    <Select
                      id="broadcast-type"
                      value={form.type}
                      onChange={(event) => setForm({ ...form, type: event.target.value })}
                    >
                      {BROADCAST_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Title" htmlFor="broadcast-title" required>
                    <Input
                      id="broadcast-title"
                      value={form.title}
                      minLength={3}
                      maxLength={80}
                      required
                      placeholder="A new pistachio cake"
                      onChange={(event) => setForm({ ...form, title: event.target.value })}
                    />
                  </Field>
                  <Field
                    label="Message"
                    htmlFor="broadcast-body"
                    required
                    hint="Keep it to one or two warm sentences."
                  >
                    <Textarea
                      id="broadcast-body"
                      value={form.body}
                      minLength={5}
                      maxLength={240}
                      rows={3}
                      required
                      placeholder="Made with slow-roasted pistachios. Available this weekend."
                      onChange={(event) => setForm({ ...form, body: event.target.value })}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label={form.attachCoupon ? 'Coupon code' : 'Mention a coupon'}
                      htmlFor="broadcast-coupon"
                      optional={!form.attachCoupon}
                      required={form.attachCoupon}
                      hint={
                        form.attachCoupon
                          ? 'This code will be created and made live with the send.'
                          : 'Use an existing code, or attach a new coupon below.'
                      }
                    >
                      <Input
                        id="broadcast-coupon"
                        value={form.couponCode}
                        maxLength={40}
                        placeholder="PISTACHIO10"
                        onChange={(event) => setForm({ ...form, couponCode: event.target.value })}
                      />
                    </Field>
                    <Field label="Link" htmlFor="broadcast-link" optional hint="The storefront page this opens.">
                      <Input
                        id="broadcast-link"
                        value={form.link}
                        maxLength={160}
                        placeholder="/shop"
                        onChange={(event) => setForm({ ...form, link: event.target.value })}
                      />
                    </Field>
                  </div>

                  <div className="rounded-sm border border-line/60 bg-canvas/40 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[0.76rem] font-medium text-ink">Attach a new coupon</p>
                        <p className="mt-0.5 text-[0.66rem] leading-relaxed text-muted">
                          Percentage or fixed amount, limited to a category or cake if you like.
                        </p>
                      </div>
                      <Toggle
                        checked={form.attachCoupon}
                        onChange={(value) => setForm({ ...form, attachCoupon: value })}
                        label="Attach a new coupon"
                      />
                    </div>

                    {form.attachCoupon ? (
                      <div className="mt-4 space-y-3 border-t border-line/60 pt-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Discount type" htmlFor="coupon-type">
                            <Select
                              id="coupon-type"
                              value={form.couponType}
                              onChange={(event) =>
                                setForm({ ...form, couponType: event.target.value })
                              }
                            >
                              <option value="PERCENT">Percentage off</option>
                              <option value="FIXED">Fixed amount off</option>
                            </Select>
                          </Field>
                          <Field
                            label={form.couponType === 'PERCENT' ? 'Percentage' : 'Amount (₹)'}
                            htmlFor="coupon-value"
                            required
                          >
                            <Input
                              id="coupon-value"
                              type="number"
                              min="1"
                              max={form.couponType === 'PERCENT' ? 90 : undefined}
                              step={form.couponType === 'PERCENT' ? 1 : 1}
                              value={form.couponValue}
                              onChange={(event) =>
                                setForm({ ...form, couponValue: event.target.value })
                              }
                            />
                          </Field>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Minimum order (₹)" htmlFor="coupon-min" optional>
                            <Input
                              id="coupon-min"
                              type="number"
                              min="0"
                              step="1"
                              value={form.couponMinOrder}
                              placeholder="No minimum"
                              onChange={(event) =>
                                setForm({ ...form, couponMinOrder: event.target.value })
                              }
                            />
                          </Field>
                          <Field label="Total uses" htmlFor="coupon-limit" optional>
                            <Input
                              id="coupon-limit"
                              type="number"
                              min="1"
                              step="1"
                              value={form.couponUsageLimit}
                              placeholder="Unlimited"
                              onChange={(event) =>
                                setForm({ ...form, couponUsageLimit: event.target.value })
                              }
                            />
                          </Field>
                        </div>

                        <Field label="Applies to" htmlFor="coupon-destination">
                          <Select
                            id="coupon-destination"
                            value={form.couponDestination}
                            onChange={(event) =>
                              setForm({
                                ...form,
                                couponDestination: event.target.value,
                                couponDestinationId: '',
                              })
                            }
                          >
                            <option value="ALL">The whole menu</option>
                            <option value="CATEGORY">One category</option>
                            <option value="PRODUCT">One cake</option>
                          </Select>
                        </Field>

                        {form.couponDestination === 'CATEGORY' ? (
                          <Field label="Category" htmlFor="coupon-category" required>
                            <Select
                              id="coupon-category"
                              value={form.couponDestinationId}
                              onChange={(event) =>
                                setForm({ ...form, couponDestinationId: event.target.value })
                              }
                            >
                              <option value="">Choose a category</option>
                              {couponOptions.categories.map((category) => (
                                <option key={category.id} value={category.id}>
                                  {category.name}
                                </option>
                              ))}
                            </Select>
                          </Field>
                        ) : null}

                        {form.couponDestination === 'PRODUCT' ? (
                          <Field label="Cake" htmlFor="coupon-product" required>
                            <Select
                              id="coupon-product"
                              value={form.couponDestinationId}
                              onChange={(event) =>
                                setForm({ ...form, couponDestinationId: event.target.value })
                              }
                            >
                              <option value="">Choose a cake</option>
                              {couponOptions.products.map((product) => (
                                <option key={product.id} value={product.id}>
                                  {product.name}
                                </option>
                              ))}
                            </Select>
                          </Field>
                        ) : null}

                        <p className="text-[0.64rem] leading-relaxed text-muted">
                          One use per customer. The code, value and destination are recorded in the
                          coupon report and audit log.
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="brand"
                  size="sm"
                  icon={Send}
                  className="mt-5 w-full"
                  loading={busy === 'send'}
                >
                  Send to opted-in customers
                </Button>
                <p className="mt-3 text-[0.66rem] leading-relaxed text-muted">
                  Sent offers are recorded in the audit log. Birthday treats are sent from the
                  Birthdays desk.
                </p>
              </form>
            ) : (
              <Notice tone="neutral">
                Your role can read studio notifications but not send marketing offers. Ask the owner
                or manager if you need the composer.
              </Notice>
            )}
          </aside>
        </div>
      </Container>
    </div>
  )
}
