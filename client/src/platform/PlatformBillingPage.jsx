import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BanknoteArrowDown,
  Check,
  FileText,
  Landmark,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Undo2,
  Wallet,
  X,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Select } from '../design-system/components/forms/Select'
import { Textarea } from '../design-system/components/forms/Textarea'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { readJSON, writeJSON } from '../design-system/utilities/storage'
import { usePlatformAuth } from './PlatformAuthContext'
import { platformApi } from './lib/platformApi'
import { Stat, Th, formatPlatformDate } from './components/PlatformUi'

const INVOICE_STATUS = {
  OPEN: { label: 'Open', tone: 'warning' },
  PAID: { label: 'Paid', tone: 'success' },
  VOID: { label: 'Void', tone: 'neutral' },
}

const PAYMENT_STATUS = {
  AWAITING_VERIFICATION: { label: 'Awaiting verification', tone: 'warning' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
}

const COMMISSION_STATUS = {
  PENDING: { label: 'Pending', tone: 'warning' },
  COLLECTED: { label: 'Collected', tone: 'success' },
}

const METHOD_LABELS = {
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CASH: 'Cash',
}

const BILLING_STATE_KEY = 'atelier.platformBillingState.v1'

function savedBillingState() {
  const saved = readJSON(BILLING_STATE_KEY, null)
  return saved && typeof saved === 'object' ? saved : null
}

function formatINR(paise, { decimals = false } = {}) {
  return `₹${(Number(paise ?? 0) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  })}`
}

function formatPercent(bps) {
  const value = Number(bps ?? 0) / 100
  return `${Number.isInteger(value) ? value : value.toFixed(2)}%`
}

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function monthsAgoISO(months) {
  const date = new Date()
  date.setUTCMonth(date.getUTCMonth() - months)
  return date.toISOString().slice(0, 10)
}

function isoToStart(value) {
  return new Date(`${value}T00:00:00.000Z`).toISOString()
}

function isoToEnd(value) {
  return new Date(`${value}T23:59:59.999Z`).toISOString()
}

function toPaiseFromRupees(value) {
  if (value === '' || value == null) return 0
  return Math.round(Number(value) * 100)
}

function StatusBadge({ map, status }) {
  const meta = map[status] ?? { label: status, tone: 'neutral' }
  return <Badge tone={meta.tone}>{meta.label}</Badge>
}

export function PlatformBillingPage() {
  const { user } = usePlatformAuth()
  const canManage = user?.platformRole === 'OWNER' || user?.platformRole === 'ADMIN'

  const [restoredBillingState] = useState(savedBillingState)
  const [range, setRange] = useState(() => ({
    from: restoredBillingState?.range?.from || monthsAgoISO(5),
    to: restoredBillingState?.range?.to || todayISO(),
  }))
  const [appliedRange, setAppliedRange] = useState(range)

  const [revenue, setRevenue] = useState(null)
  const [invoices, setInvoices] = useState([])
  const [invoiceFilters, setInvoiceFilters] = useState(() => ({
    q: restoredBillingState?.invoiceFilters?.q || '',
    status: restoredBillingState?.invoiceFilters?.status || '',
  }))
  const [commissions, setCommissions] = useState({ entries: [], summary: null })
  const [commissionFilters, setCommissionFilters] = useState(() => ({
    q: restoredBillingState?.commissionFilters?.q || '',
    status: restoredBillingState?.commissionFilters?.status || '',
    type: restoredBillingState?.commissionFilters?.type || '',
  }))
  const [settlements, setSettlements] = useState([])
  const [payments, setPayments] = useState([])
  const [shops, setShops] = useState([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busyId, setBusyId] = useState('')

  const [invoiceDialog, setInvoiceDialog] = useState(null)
  const [invoiceForm, setInvoiceForm] = useState({
    shopId: '',
    billingCycle: 'MONTHLY',
    discountRupees: '',
    notes: '',
  })
  const [paymentForm, setPaymentForm] = useState({
    amountRupees: '',
    method: 'UPI',
    reference: '',
    note: '',
  })
  const [dialogError, setDialogError] = useState('')
  const [saving, setSaving] = useState(false)

  const [settleOpen, setSettleOpen] = useState(false)
  const [settleForm, setSettleForm] = useState({
    shopId: '',
    from: monthsAgoISO(1),
    to: todayISO(),
    method: 'BANK_TRANSFER',
    reference: '',
    notes: '',
  })

  const [rateShopId, setRateShopId] = useState('')
  const [rateValue, setRateValue] = useState('')

  const [settlePreview, setSettlePreview] = useState(null)
  const [settlePreviewLoading, setSettlePreviewLoading] = useState(false)

  const loadRevenue = useCallback(async () => {
    const result = await platformApi.getRevenue({
      from: isoToStart(appliedRange.from),
      to: isoToEnd(appliedRange.to),
    })
    setRevenue(result)
  }, [appliedRange])

  const loadInvoices = useCallback(async () => {
    const result = await platformApi.listInvoices({
      q: invoiceFilters.q.trim() || undefined,
      status: invoiceFilters.status || undefined,
      limit: 25,
    })
    setInvoices(result.invoices)
  }, [invoiceFilters])

  const loadCommissions = useCallback(async () => {
    const result = await platformApi.listCommissions({
      q: commissionFilters.q.trim() || undefined,
      status: commissionFilters.status || undefined,
      type: commissionFilters.type || undefined,
      limit: 25,
    })
    setCommissions({ entries: result.entries, summary: result.summary })
  }, [commissionFilters])

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [settlementResult, paymentResult, shopResult] = await Promise.all([
        platformApi.listSettlements({ limit: 15 }),
        platformApi.listInvoicePayments({ limit: 12 }),
        platformApi.listShops({ limit: 100 }),
      ])
      setSettlements(settlementResult.settlements)
      setPayments(paymentResult.payments)
      setShops(shopResult.shops)
      await Promise.all([loadRevenue(), loadInvoices(), loadCommissions()])
    } catch (loadError) {
      setError(loadError?.message || 'Billing data could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [loadRevenue, loadInvoices, loadCommissions])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  // Filters and the reporting window survive a reload or an app restart, so the
  // finance team resumes exactly where it left off.
  useEffect(() => {
    writeJSON(BILLING_STATE_KEY, { range, invoiceFilters, commissionFilters })
  }, [range, invoiceFilters, commissionFilters])

  // Show the bakery's live commission balance before a settlement is recorded,
  // so the finance team never collects a figure it cannot see.
  useEffect(() => {
    if (!settleOpen || !settleForm.shopId) {
      setSettlePreview(null)
      setSettlePreviewLoading(false)
      return undefined
    }

    let cancelled = false
    setSettlePreviewLoading(true)
    platformApi
      .getShopBilling(settleForm.shopId)
      .then((billing) => {
        if (!cancelled) setSettlePreview(billing?.summary ?? null)
      })
      .catch(() => {
        if (!cancelled) setSettlePreview(null)
      })
      .finally(() => {
        if (!cancelled) setSettlePreviewLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [settleOpen, settleForm.shopId])

  const summary = revenue?.totals ?? null
  const activeShops = useMemo(() => shops.filter((shop) => shop.status !== 'CANCELLED'), [shops])

  function applyFilters(event) {
    event.preventDefault()
    setAppliedRange(range)
    setFeedback('')
  }

  function openCreateInvoice(shopId = '') {
    setInvoiceForm({
      shopId,
      billingCycle: 'MONTHLY',
      discountRupees: '',
      notes: '',
    })
    setPaymentForm({ amountRupees: '', method: 'UPI', reference: '', note: '' })
    setDialogError('')
    setInvoiceDialog({ mode: 'create' })
  }

  function openManageInvoice(invoice) {
    setInvoiceForm({
      shopId: invoice.shop?.id ?? '',
      billingCycle: invoice.billingCycle,
      discountRupees: '',
      notes: '',
    })
    setPaymentForm({
      amountRupees: String((invoice.outstandingPaise ?? 0) / 100),
      method: 'UPI',
      reference: '',
      note: '',
    })
    setDialogError('')
    setInvoiceDialog({ mode: 'manage', invoice })
  }

  const openInvoice = invoiceDialog?.mode === 'manage' ? invoiceDialog.invoice : null

  function refreshManagedInvoice(nextInvoice) {
    setInvoiceDialog((current) =>
      current?.mode === 'manage' ? { ...current, invoice: nextInvoice } : current,
    )
    setInvoices((current) =>
      current.map((item) => (item.id === nextInvoice.id ? nextInvoice : item)),
    )
  }

  async function handleCreateInvoice(event) {
    event.preventDefault()
    setDialogError('')
    if (!invoiceForm.shopId) {
      setDialogError('Choose the bakery this invoice belongs to.')
      return
    }
    setSaving(true)
    try {
      const invoice = await platformApi.createInvoice({
        shopId: invoiceForm.shopId,
        billingCycle: invoiceForm.billingCycle,
        discountPaise: toPaiseFromRupees(invoiceForm.discountRupees),
        ...(invoiceForm.notes.trim() ? { notes: invoiceForm.notes.trim() } : {}),
      })
      setInvoiceDialog(null)
      setFeedback(`Invoice ${invoice.number} issued for ${formatINR(invoice.totalPaise)}.`)
      await Promise.all([loadInvoices(), loadRevenue()])
    } catch (createError) {
      setDialogError(createError?.message || 'The invoice could not be issued.')
    } finally {
      setSaving(false)
    }
  }

  async function handleRecordPayment(event) {
    event.preventDefault()
    if (!openInvoice) return
    setDialogError('')
    const amountPaise = toPaiseFromRupees(paymentForm.amountRupees)
    if (amountPaise <= 0) {
      setDialogError('Enter the amount received.')
      return
    }
    setSaving(true)
    try {
      const result = await platformApi.recordInvoicePayment(openInvoice.id, {
        amountPaise,
        method: paymentForm.method,
        ...(paymentForm.reference.trim() ? { reference: paymentForm.reference.trim() } : {}),
        ...(paymentForm.note.trim() ? { note: paymentForm.note.trim() } : {}),
      })
      refreshManagedInvoice(result.invoice)
      setPaymentForm({ amountRupees: '', method: 'UPI', reference: '', note: '' })
      setFeedback('Payment recorded. Verify it once the transfer is confirmed.')
      await Promise.all([loadInvoices(), loadRevenue()])
    } catch (recordError) {
      setDialogError(recordError?.message || 'The payment could not be recorded.')
    } finally {
      setSaving(false)
    }
  }

  async function handleVerifyPayment(payment, approve) {
    if (!openInvoice) return
    setDialogError('')
    setBusyId(payment.id)
    try {
      const result = await platformApi.verifyInvoicePayment(openInvoice.id, payment.id, {
        approve,
        ...(approve ? {} : { note: 'Rejected from the platform console.' }),
      })
      refreshManagedInvoice(result.invoice)
      setFeedback(
        approve
          ? `Payment verified. Invoice is now ${result.invoice.status.toLowerCase()}.`
          : 'Payment rejected. The bakery can submit a corrected reference.',
      )
      await Promise.all([loadInvoices(), loadRevenue(), platformApi.listInvoicePayments({ limit: 12 }).then((r) => setPayments(r.payments))])
    } catch (verifyError) {
      setDialogError(verifyError?.message || 'The payment could not be reviewed.')
    } finally {
      setBusyId('')
    }
  }

  async function handleVoidInvoice(invoice) {
    setBusyId(invoice.id)
    setError('')
    try {
      const next = await platformApi.voidInvoice(invoice.id)
      if (openInvoice?.id === invoice.id) refreshManagedInvoice(next)
      setFeedback(`Invoice ${next.number} voided.`)
      await Promise.all([loadInvoices(), loadRevenue()])
    } catch (voidError) {
      setError(voidError?.message || 'The invoice could not be voided.')
    } finally {
      setBusyId('')
    }
  }

  async function handleReverse(entry) {
    setBusyId(entry.id)
    setError('')
    try {
      await platformApi.reverseCommission(entry.id, {
        reason: 'Reversed from the platform console',
      })
      setFeedback(`Reversal recorded for order ${entry.orderCode}.`)
      await Promise.all([loadCommissions(), loadRevenue()])
    } catch (reverseError) {
      setError(reverseError?.message || 'The commission could not be reversed.')
    } finally {
      setBusyId('')
    }
  }

  async function handleSettlement(event) {
    event.preventDefault()
    setDialogError('')
    if (!settleForm.shopId) {
      setDialogError('Choose the bakery you are settling with.')
      return
    }
    setSaving(true)
    try {
      const settlement = await platformApi.createSettlement({
        shopId: settleForm.shopId,
        periodStart: isoToStart(settleForm.from),
        periodEnd: isoToEnd(settleForm.to),
        method: settleForm.method,
        ...(settleForm.reference.trim() ? { reference: settleForm.reference.trim() } : {}),
        ...(settleForm.notes.trim() ? { notes: settleForm.notes.trim() } : {}),
      })
      setSettleOpen(false)
      setFeedback(
        `Settlement ${settlement.number} recorded for ${formatINR(settlement.amountPaise)} across ${settlement.entryCount} entries.`,
      )
      await Promise.all([loadCommissions(), loadAll()])
    } catch (settleError) {
      setDialogError(settleError?.message || 'The settlement could not be recorded.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveRate(shop) {
    setBusyId(shop.id)
    setError('')
    try {
      const value = rateValue.trim() === '' ? null : Number(rateValue)
      if (value != null && (!Number.isFinite(value) || value < 0 || value > 20)) {
        throw new Error('Enter a percentage between 0 and 20, or leave it blank for the plan rate.')
      }
      const bps = value == null ? null : Math.round(value * 100)
      await platformApi.updateShopCommission(shop.id, bps)
      setFeedback(
        bps == null
          ? `${shop.name} now follows its plan’s commission rate.`
          : `${shop.name} commission set to ${formatPercent(bps)}.`,
      )
      setRateShopId('')
      setRateValue('')
      const shopResult = await platformApi.listShops({ limit: 100 })
      setShops(shopResult.shops)
      await loadRevenue()
    } catch (rateError) {
      setError(rateError?.message || 'The commission rate could not be saved.')
    } finally {
      setBusyId('')
    }
  }

  const overdueCount = invoices.filter((invoice) => invoice.isOverdue).length

  return (
    <Container className="space-y-8">
      <header className="flex flex-col gap-5 border-b border-line/60 pb-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <Eyebrow rule>Platform · Billing</Eyebrow>
          <h1 className="mt-5 font-display text-[2.2rem] leading-tight text-ink sm:text-[2.7rem]">
            Every rupee, accounted for
          </h1>
          <p className="mt-3 text-[0.88rem] leading-relaxed text-muted">
            Subscription invoices, commission on completed orders and settlement records live in
            one append-only ledger. Commission is charged on merchandise after discounts and loyalty
            redemption — never on delivery fees.
          </p>
        </div>

        <form onSubmit={applyFilters} className="flex flex-wrap items-end gap-2">
          <Field label="From" htmlFor="revenue-from">
            <Input
              id="revenue-from"
              type="date"
              value={range.from}
              onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))}
              className="h-10 w-40 text-[0.78rem]"
            />
          </Field>
          <Field label="To" htmlFor="revenue-to">
            <Input
              id="revenue-to"
              type="date"
              value={range.to}
              onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))}
              className="h-10 w-40 text-[0.78rem]"
            />
          </Field>
          <Button type="submit" size="sm" variant="outline" icon={RefreshCw}>
            Apply
          </Button>
        </form>
      </header>

      {error ? (
        <Notice tone="warning" title="Billing needs attention">
          {error}
        </Notice>
      ) : null}
      {feedback ? (
        <Notice tone="success" title="Recorded">
          {feedback}
        </Notice>
      ) : null}

      {loading && !summary ? (
        <div className="flex items-center justify-center gap-3 py-16 text-[0.68rem] uppercase tracking-[0.18em] text-muted">
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
          Reading the ledger
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <Stat
              label="Invoiced"
              value={formatINR(summary?.invoicedPaise)}
              hint="Subscription invoices issued in range"
            />
            <Stat
              label="Subscription collected"
              value={formatINR(summary?.invoiceCollectedPaise)}
              hint="Verified payments on those invoices"
              tone="success"
            />
            <Stat
              label="Invoices outstanding"
              value={formatINR(summary?.invoiceOutstandingPaise)}
              hint={`${overdueCount} overdue in the current list`}
              tone="warning"
            />
            <Stat
              label="Commission earned"
              value={formatINR(summary?.commissionNetEarnedPaise ?? summary?.commissionEarnedPaise)}
              hint="Charges net of reversals in range"
              tone="brand"
            />
            <Stat
              label="Commission outstanding"
              value={formatINR(summary?.commissionOutstandingPaise)}
              hint="Live pending balance across all shops"
              tone="danger"
            />
          </dl>

          <section className="rounded-md border border-line/70 bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 px-5 py-4">
              <div>
                <h2 className="font-display text-[1.35rem] leading-none text-ink">
                  Revenue by bakery
                </h2>
                <p className="mt-1 text-[0.68rem] text-muted">
                  Collected subscriptions plus settled commission in the selected range.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canManage ? (
                  <Button size="sm" icon={Plus} onClick={() => openCreateInvoice()}>
                    New invoice
                  </Button>
                ) : null}
                {canManage ? (
                  <Button
                    size="sm"
                    variant="outline"
                    icon={Landmark}
                    onClick={() => {
                      setSettleForm({
                        shopId: activeShops[0]?.id ?? '',
                        from: monthsAgoISO(1),
                        to: todayISO(),
                        method: 'BANK_TRANSFER',
                        reference: '',
                        notes: '',
                      })
                      setDialogError('')
                      setSettleOpen(true)
                    }}
                  >
                    Record settlement
                  </Button>
                ) : null}
              </div>
            </div>

            {revenue?.shops?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[52rem] text-left text-[0.78rem]">
                  <thead className="border-b border-line/60 bg-sand/25">
                    <tr>
                      <Th>Bakery</Th>
                      <Th className="text-right">Invoiced</Th>
                      <Th className="text-right">Subscriptions collected</Th>
                      <Th className="text-right">Commission earned</Th>
                      <Th className="text-right">Commission pending</Th>
                      <Th className="text-right">Settled</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {revenue.shops.map((row) => (
                      <tr key={row.shop.id} className="border-b border-line/40 last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-medium text-ink">{row.shop.name}</p>
                          <p className="font-mono text-[0.64rem] text-muted">{row.shop.slug}</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(row.invoicedPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(row.invoiceCollectedPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(row.commissionEarnedPaise + row.commissionReversedPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(row.commissionOutstandingPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(row.settledPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={Wallet}
                title="No billing activity in this range"
                description="Issue an invoice or complete an order to start the ledger."
              />
            )}
          </section>

          <section className="rounded-md border border-line/70 bg-paper">
            <div className="flex flex-col gap-3 border-b border-line/60 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <h2 className="font-display text-[1.35rem] leading-none text-ink">Invoices</h2>
                <p className="mt-1 text-[0.68rem] text-muted">
                  Plan-priced invoices with recorded and verified payments.
                </p>
              </div>
              <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:justify-end">
                <div className="relative sm:w-64">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                  />
                  <Input
                    type="search"
                    value={invoiceFilters.q}
                    onChange={(event) =>
                      setInvoiceFilters((current) => ({ ...current, q: event.target.value }))
                    }
                    placeholder="Search invoice, plan or bakery"
                    aria-label="Search invoices"
                    className="h-10 pl-10 text-[0.8rem]"
                  />
                </div>
                <Select
                  aria-label="Filter invoices by status"
                  value={invoiceFilters.status}
                  onChange={(event) =>
                    setInvoiceFilters((current) => ({ ...current, status: event.target.value }))
                  }
                  className="h-10 text-[0.78rem] sm:w-40"
                >
                  <option value="">All statuses</option>
                  <option value="OPEN">Open</option>
                  <option value="PAID">Paid</option>
                  <option value="VOID">Void</option>
                </Select>
              </div>
            </div>

            {invoices.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[60rem] text-left text-[0.78rem]">
                  <thead className="border-b border-line/60 bg-sand/25">
                    <tr>
                      <Th>Invoice</Th>
                      <Th>Bakery</Th>
                      <Th>Plan</Th>
                      <Th>Period</Th>
                      <Th className="text-right">Total</Th>
                      <Th className="text-right">Paid</Th>
                      <Th>Status</Th>
                      <Th>Actions</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => (
                      <tr key={invoice.id} className="border-b border-line/40 last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-mono text-[0.72rem] text-ink">{invoice.number}</p>
                          <p className="mt-0.5 text-[0.62rem] text-muted">
                            Issued {formatPlatformDate(invoice.issuedAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-ink">{invoice.shop?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-muted">
                          {invoice.planName}
                          <span className="ml-1 text-[0.6rem] uppercase tracking-[0.1em]">
                            {invoice.billingCycle === 'ANNUAL' ? 'annual' : 'monthly'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[0.72rem] text-muted">
                          {formatPlatformDate(invoice.periodStart)} –{' '}
                          {formatPlatformDate(invoice.periodEnd)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(invoice.totalPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(invoice.paidPaise)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge map={INVOICE_STATUS} status={invoice.status} />
                            {invoice.isOverdue ? <Badge tone="danger">Overdue</Badge> : null}
                            {invoice.pendingVerificationPaise > 0 ? (
                              <Badge tone="info">Review payment</Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={FileText}
                              onClick={() => openManageInvoice(invoice)}
                            >
                              Open
                            </Button>
                            {canManage && invoice.status === 'OPEN' && invoice.paidPaise === 0 ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                icon={X}
                                onClick={() => handleVoidInvoice(invoice)}
                                loading={busyId === invoice.id}
                              >
                                Void
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={Receipt}
                title="No invoices match"
                description="Change the filters or issue the first subscription invoice."
              />
            )}
          </section>

          <section className="rounded-md border border-line/70 bg-paper">
            <div className="flex flex-col gap-3 border-b border-line/60 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <h2 className="font-display text-[1.35rem] leading-none text-ink">
                  Commission ledger
                </h2>
                <p className="mt-1 text-[0.68rem] text-muted">
                  Frozen on completion, reversed rather than edited. Pending{' '}
                  {formatINR(commissions.summary?.pendingPaise)} · collected{' '}
                  {formatINR(commissions.summary?.collectedPaise)}
                </p>
              </div>
              <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:justify-end">
                <div className="relative sm:w-56">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
                  />
                  <Input
                    type="search"
                    value={commissionFilters.q}
                    onChange={(event) =>
                      setCommissionFilters((current) => ({ ...current, q: event.target.value }))
                    }
                    placeholder="Order or bakery"
                    aria-label="Search commission entries"
                    className="h-10 pl-10 text-[0.8rem]"
                  />
                </div>
                <Select
                  aria-label="Filter commission by status"
                  value={commissionFilters.status}
                  onChange={(event) =>
                    setCommissionFilters((current) => ({ ...current, status: event.target.value }))
                  }
                  className="h-10 text-[0.78rem] sm:w-36"
                >
                  <option value="">All statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="COLLECTED">Collected</option>
                </Select>
                <Select
                  aria-label="Filter commission by type"
                  value={commissionFilters.type}
                  onChange={(event) =>
                    setCommissionFilters((current) => ({ ...current, type: event.target.value }))
                  }
                  className="h-10 text-[0.78rem] sm:w-36"
                >
                  <option value="">Charges and reversals</option>
                  <option value="CHARGE">Charges</option>
                  <option value="REVERSAL">Reversals</option>
                </Select>
              </div>
            </div>

            {commissions.entries.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[58rem] text-left text-[0.78rem]">
                  <thead className="border-b border-line/60 bg-sand/25">
                    <tr>
                      <Th>Order</Th>
                      <Th>Bakery</Th>
                      <Th className="text-right">Base</Th>
                      <Th className="text-right">Rate</Th>
                      <Th className="text-right">Commission</Th>
                      <Th>Status</Th>
                      <Th>Earned</Th>
                      <Th>Actions</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {commissions.entries.map((entry) => (
                      <tr key={entry.id} className="border-b border-line/40 last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-mono text-[0.72rem] text-ink">{entry.orderCode}</p>
                          <p className="mt-0.5 text-[0.62rem] text-muted">
                            {entry.type === 'REVERSAL' ? 'Reversal' : 'Completion charge'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-muted">{entry.shop?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatINR(entry.basePaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatPercent(entry.rateBps)}
                        </td>
                        <td
                          className={cn(
                            'px-4 py-3 text-right font-medium tabular-nums',
                            entry.amountPaise < 0 ? 'text-danger' : 'text-ink',
                          )}
                        >
                          {formatINR(entry.amountPaise)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge map={COMMISSION_STATUS} status={entry.status} />
                        </td>
                        <td className="px-4 py-3 text-[0.72rem] text-muted">
                          {formatPlatformDate(entry.earnedAt)}
                        </td>
                        <td className="px-4 py-3">
                          {canManage && entry.type === 'CHARGE' ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={Undo2}
                              onClick={() => handleReverse(entry)}
                              loading={busyId === entry.id}
                            >
                              Reverse
                            </Button>
                          ) : (
                            <span className="text-[0.7rem] text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={BanknoteArrowDown}
                title="No commission entries yet"
                description="Commission is written when an order is completed, then settled in batches."
              />
            )}
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <section className="rounded-md border border-line/70 bg-paper">
              <div className="border-b border-line/60 px-5 py-4">
                <h2 className="font-display text-[1.25rem] leading-none text-ink">Settlements</h2>
                <p className="mt-1 text-[0.66rem] text-muted">
                  Each record closes the pending commission entries it contains. Negative totals are
                  credits owed to the bakery.
                </p>
              </div>
              {settlements.length ? (
                <ul className="divide-y divide-line/40">
                  {settlements.map((settlement) => (
                    <li key={settlement.id} className="flex items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="font-mono text-[0.72rem] text-ink">{settlement.number}</p>
                        <p className="mt-0.5 text-[0.7rem] text-muted">
                          {settlement.shop?.name} · {formatPlatformDate(settlement.periodStart)} –{' '}
                          {formatPlatformDate(settlement.periodEnd)}
                        </p>
                        <p className="mt-0.5 text-[0.62rem] text-muted">
                          {settlement.entryCount} entries · {METHOD_LABELS[settlement.method] ?? settlement.method}
                          {settlement.reference ? ` · ${settlement.reference}` : ''}
                        </p>
                      </div>
                      <p
                        className={cn(
                          'shrink-0 text-right font-medium tabular-nums',
                          settlement.amountPaise < 0 ? 'text-danger' : 'text-ink',
                        )}
                      >
                        {formatINR(settlement.amountPaise)}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={Landmark}
                  title="Nothing settled yet"
                  description="Collect pending commission into a settlement record."
                />
              )}
            </section>

            <section className="rounded-md border border-line/70 bg-paper">
              <div className="border-b border-line/60 px-5 py-4">
                <h2 className="font-display text-[1.25rem] leading-none text-ink">
                  Subscription payments
                </h2>
                <p className="mt-1 text-[0.66rem] text-muted">
                  Every recorded transfer with its verification state.
                </p>
              </div>
              {payments.length ? (
                <ul className="divide-y divide-line/40">
                  {payments.map((payment) => (
                    <li key={payment.id} className="flex items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="text-[0.74rem] text-ink">
                          {payment.invoice?.number} · {payment.invoice?.shop?.name}
                        </p>
                        <p className="mt-0.5 text-[0.64rem] text-muted">
                          {METHOD_LABELS[payment.method] ?? payment.method}
                          {payment.reference ? ` · ${payment.reference}` : ''} ·{' '}
                          {formatPlatformDate(payment.createdAt)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-medium tabular-nums text-ink">
                          {formatINR(payment.amountPaise)}
                        </p>
                        <StatusBadge map={PAYMENT_STATUS} status={payment.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={Receipt}
                  title="No subscription payments"
                  description="Record a bank transfer against an invoice to start the history."
                />
              )}
            </section>
          </div>

          <section className="rounded-md border border-line/70 bg-paper">
            <div className="border-b border-line/60 px-5 py-4">
              <h2 className="font-display text-[1.25rem] leading-none text-ink">
                Commission settings
              </h2>
              <p className="mt-1 text-[0.66rem] text-muted">
                Leave a bakery&apos;s rate blank to follow its plan. Existing ledger rows keep the
                rate they were charged at.
              </p>
            </div>
            {activeShops.length ? (
              <ul className="divide-y divide-line/40">
                {activeShops.map((shop) => (
                  <li
                    key={shop.id}
                    className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-[0.78rem] font-medium text-ink">{shop.name}</p>
                      <p className="mt-0.5 text-[0.64rem] text-muted">
                        {shop.subscription?.plan?.name ?? 'No plan'} ·{' '}
                        {shop.commissionBps == null
                          ? 'plan rate'
                          : `${formatPercent(shop.commissionBps)} override`}
                      </p>
                    </div>
                    {rateShopId === shop.id ? (
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min="0"
                          max="20"
                          step="0.05"
                          aria-label={`Commission percent for ${shop.name}`}
                          value={rateValue}
                          onChange={(event) => setRateValue(event.target.value)}
                          placeholder="Plan rate"
                          className="h-9 w-28 text-[0.78rem]"
                        />
                        <Button
                          size="sm"
                          icon={Check}
                          onClick={() => handleSaveRate(shop)}
                          loading={busyId === shop.id}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setRateShopId('')
                            setRateValue('')
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : canManage ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRateShopId(shop.id)
                          setRateValue(
                            shop.commissionBps == null ? '' : String(shop.commissionBps / 100),
                          )
                          setError('')
                        }}
                      >
                        Edit rate
                      </Button>
                    ) : (
                      <span className="text-[0.7rem] text-muted">
                        {shop.commissionBps == null ? 'Plan rate' : formatPercent(shop.commissionBps)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={Wallet}
                title="No bakeries"
                description="Onboard a bakery before setting its commission rate."
              />
            )}
          </section>
        </>
      )}

      <Dialog
        open={Boolean(invoiceDialog)}
        onClose={saving ? () => {} : () => setInvoiceDialog(null)}
        title={openInvoice ? `Invoice ${openInvoice.number}` : 'New subscription invoice'}
        description={
          openInvoice
            ? `${openInvoice.shop?.name ?? 'Bakery'} · ${openInvoice.planName} · ${formatPlatformDate(openInvoice.periodStart)} – ${formatPlatformDate(openInvoice.periodEnd)}`
            : 'Pick a bakery and the invoice is priced from its live subscription plan.'
        }
        size="lg"
        bodyClassName="px-6 py-5"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" size="sm" onClick={() => setInvoiceDialog(null)} disabled={saving}>
              Close
            </Button>
            {openInvoice ? null : (
              <Button type="submit" form="invoice-form" size="sm" loading={saving}>
                Issue invoice
              </Button>
            )}
          </div>
        }
      >
        {dialogError ? (
          <Notice tone="warning" title="That did not go through">
            {dialogError}
          </Notice>
        ) : null}

        {openInvoice ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-sm border border-line/60 px-3 py-2">
                <p className="text-[0.56rem] uppercase tracking-[0.14em] text-muted">Total</p>
                <p className="mt-1 text-[0.85rem] tabular-nums text-ink">
                  {formatINR(openInvoice.totalPaise)}
                </p>
              </div>
              <div className="rounded-sm border border-line/60 px-3 py-2">
                <p className="text-[0.56rem] uppercase tracking-[0.14em] text-muted">Paid</p>
                <p className="mt-1 text-[0.85rem] tabular-nums text-ink">
                  {formatINR(openInvoice.paidPaise)}
                </p>
              </div>
              <div className="rounded-sm border border-line/60 px-3 py-2">
                <p className="text-[0.56rem] uppercase tracking-[0.14em] text-muted">Outstanding</p>
                <p className="mt-1 text-[0.85rem] tabular-nums text-ink">
                  {formatINR(openInvoice.outstandingPaise)}
                </p>
              </div>
              <div className="rounded-sm border border-line/60 px-3 py-2">
                <p className="text-[0.56rem] uppercase tracking-[0.14em] text-muted">Due</p>
                <p className="mt-1 text-[0.85rem] text-ink">
                  {formatPlatformDate(openInvoice.dueDate)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <StatusBadge map={INVOICE_STATUS} status={openInvoice.status} />
              {openInvoice.isOverdue ? <Badge tone="danger">Overdue</Badge> : null}
              {openInvoice.discountPaise ? (
                <Badge tone="champagne">
                  {formatINR(openInvoice.discountPaise)} discount
                </Badge>
              ) : null}
            </div>

            <div>
              <h3 className="text-[0.6rem] font-medium uppercase tracking-[0.18em] text-brand">
                Payment history
              </h3>
              {openInvoice.payments?.length ? (
                <ul className="mt-2 divide-y divide-line/40 rounded-sm border border-line/60">
                  {openInvoice.payments.map((payment) => (
                    <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[0.76rem] text-ink">
                          {formatINR(payment.amountPaise)} ·{' '}
                          {METHOD_LABELS[payment.method] ?? payment.method}
                          {payment.reference ? ` · ${payment.reference}` : ''}
                        </p>
                        <p className="mt-0.5 text-[0.62rem] text-muted">
                          Recorded {formatPlatformDate(payment.createdAt)}
                          {payment.verifiedAt
                            ? ` · verified by ${payment.verifiedBy?.name ?? 'platform team'}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge map={PAYMENT_STATUS} status={payment.status} />
                        {canManage && payment.status === 'AWAITING_VERIFICATION' ? (
                          <>
                            <Button
                              size="sm"
                              icon={Check}
                              onClick={() => handleVerifyPayment(payment, true)}
                              loading={busyId === payment.id}
                            >
                              Verify
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleVerifyPayment(payment, false)}
                              disabled={busyId === payment.id}
                            >
                              Reject
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[0.72rem] text-muted">No payments recorded yet.</p>
              )}
            </div>

            {canManage && openInvoice.status === 'OPEN' ? (
              <form onSubmit={handleRecordPayment} className="space-y-3 border-t border-line/60 pt-4">
                <h3 className="text-[0.6rem] font-medium uppercase tracking-[0.18em] text-brand">
                  Record a payment
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Amount (₹)" htmlFor="invoice-payment-amount">
                    <Input
                      id="invoice-payment-amount"
                      type="number"
                      min="1"
                      step="0.01"
                      value={paymentForm.amountRupees}
                      onChange={(event) =>
                        setPaymentForm((current) => ({
                          ...current,
                          amountRupees: event.target.value,
                        }))
                      }
                    />
                  </Field>
                  <Field label="Method" htmlFor="invoice-payment-method">
                    <Select
                      id="invoice-payment-method"
                      value={paymentForm.method}
                      onChange={(event) =>
                        setPaymentForm((current) => ({ ...current, method: event.target.value }))
                      }
                    >
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank transfer</option>
                      <option value="CASH">Cash</option>
                    </Select>
                  </Field>
                  <Field label="Reference" htmlFor="invoice-payment-reference" optional>
                    <Input
                      id="invoice-payment-reference"
                      value={paymentForm.reference}
                      onChange={(event) =>
                        setPaymentForm((current) => ({
                          ...current,
                          reference: event.target.value,
                        }))
                      }
                      placeholder="UTR or transfer ref"
                    />
                  </Field>
                </div>
                <Field label="Note" htmlFor="invoice-payment-note" optional>
                  <Input
                    id="invoice-payment-note"
                    value={paymentForm.note}
                    onChange={(event) =>
                      setPaymentForm((current) => ({ ...current, note: event.target.value }))
                    }
                    placeholder="Anything the finance team should know"
                  />
                </Field>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={saving}>
                    Record payment
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        ) : (
          <form id="invoice-form" onSubmit={handleCreateInvoice} className="space-y-4">
            <Field label="Bakery" htmlFor="invoice-shop" required>
              <Select
                id="invoice-shop"
                value={invoiceForm.shopId}
                onChange={(event) =>
                  setInvoiceForm((current) => ({ ...current, shopId: event.target.value }))
                }
              >
                <option value="">Choose a bakery</option>
                {activeShops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name} · {shop.subscription?.plan?.name ?? 'no plan'}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Billing cycle" htmlFor="invoice-cycle">
                <Select
                  id="invoice-cycle"
                  value={invoiceForm.billingCycle}
                  onChange={(event) =>
                    setInvoiceForm((current) => ({
                      ...current,
                      billingCycle: event.target.value,
                    }))
                  }
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="ANNUAL">Annual</option>
                </Select>
              </Field>
              <Field label="Discount (₹)" htmlFor="invoice-discount" optional>
                <Input
                  id="invoice-discount"
                  type="number"
                  min="0"
                  step="1"
                  value={invoiceForm.discountRupees}
                  onChange={(event) =>
                    setInvoiceForm((current) => ({
                      ...current,
                      discountRupees: event.target.value,
                    }))
                  }
                />
              </Field>
            </div>
            <Field label="Notes" htmlFor="invoice-notes" optional>
              <Textarea
                id="invoice-notes"
                rows={3}
                value={invoiceForm.notes}
                onChange={(event) =>
                  setInvoiceForm((current) => ({ ...current, notes: event.target.value }))
                }
                placeholder="Internal note for this invoice"
              />
            </Field>
          </form>
        )}
      </Dialog>

      <Dialog
        open={settleOpen}
        onClose={saving ? () => {} : () => setSettleOpen(false)}
        title="Record a commission settlement"
        description="Collect the pending commission for one bakery and period. Reversals net against charges, so a negative total is a credit to the bakery."
        size="md"
        bodyClassName="px-6 py-5"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" size="sm" onClick={() => setSettleOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="settlement-form" size="sm" loading={saving}>
              Record settlement
            </Button>
          </div>
        }
      >
        <form id="settlement-form" onSubmit={handleSettlement} className="space-y-4">
          {dialogError ? (
            <Notice tone="warning" title="That did not go through">
              {dialogError}
            </Notice>
          ) : null}
          <Field label="Bakery" htmlFor="settlement-shop" required>
            <Select
              id="settlement-shop"
              value={settleForm.shopId}
              onChange={(event) =>
                setSettleForm((current) => ({ ...current, shopId: event.target.value }))
              }
            >
              <option value="">Choose a bakery</option>
              {activeShops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
            </Select>
          </Field>
          {settleForm.shopId ? (
            <p className="rounded-sm border border-line/60 bg-sand/25 px-3 py-2 text-[0.72rem] text-muted">
              {settlePreviewLoading ? (
                'Checking the pending commission…'
              ) : settlePreview ? (
                <>
                  <span className="text-ink">
                    {formatINR(settlePreview.pendingCommissionPaise)}
                  </span>{' '}
                  pending to settle ·{' '}
                  {formatINR(settlePreview.collectedCommissionPaise)} collected so far. Only
                  entries earned inside the chosen period are included.
                </>
              ) : (
                'The pending commission could not be checked.'
              )}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From" htmlFor="settlement-from">
              <Input
                id="settlement-from"
                type="date"
                value={settleForm.from}
                onChange={(event) =>
                  setSettleForm((current) => ({ ...current, from: event.target.value }))
                }
              />
            </Field>
            <Field label="To" htmlFor="settlement-to">
              <Input
                id="settlement-to"
                type="date"
                value={settleForm.to}
                onChange={(event) =>
                  setSettleForm((current) => ({ ...current, to: event.target.value }))
                }
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Method" htmlFor="settlement-method">
              <Select
                id="settlement-method"
                value={settleForm.method}
                onChange={(event) =>
                  setSettleForm((current) => ({ ...current, method: event.target.value }))
                }
              >
                <option value="BANK_TRANSFER">Bank transfer</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
              </Select>
            </Field>
            <Field label="Reference" htmlFor="settlement-reference" optional>
              <Input
                id="settlement-reference"
                value={settleForm.reference}
                onChange={(event) =>
                  setSettleForm((current) => ({ ...current, reference: event.target.value }))
                }
                placeholder="Transfer reference"
              />
            </Field>
          </div>
          <Field label="Notes" htmlFor="settlement-notes" optional>
            <Input
              id="settlement-notes"
              value={settleForm.notes}
              onChange={(event) =>
                setSettleForm((current) => ({ ...current, notes: event.target.value }))
              }
            />
          </Field>
        </form>
      </Dialog>
    </Container>
  )
}
