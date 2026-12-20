import { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, Download, Loader2, RefreshCw, TrendingUp, Users, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Field } from '../design-system/components/forms/Field'
import { Input } from '../design-system/components/forms/Input'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { formatINR } from '../design-system/utilities/money'
import { addDays, formatShortDate, fromISODate, toISODate } from '../design-system/utilities/dates'
import { adminApi } from './lib/adminApi'

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const RANGE_PRESETS = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
]

export function AdminReportsPage() {
  const today = toISODate(new Date())
  const [range, setRange] = useState({ from: toISODate(addDays(new Date(), -29)), to: today })
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async (nextRange = range) => {
    setLoading(true)
    setError('')
    try {
      setReport(await adminApi.getReport(nextRange))
    } catch (loadError) {
      setError(loadError?.message || 'The report could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [range])

  useEffect(() => {
    load(range)
    // The range is only sent when the user presses Apply.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function applyPreset(days) {
    const next = { from: toISODate(addDays(new Date(), -(days - 1))), to: today }
    setRange(next)
    load(next)
  }

  async function download(type) {
    setDownloading(type)
    try {
      const { blob, filename } = await adminApi.downloadReportCsv(type, range)
      saveBlob(blob, filename)
      toast.success('Report downloaded', { description: filename })
    } catch (downloadError) {
      toast.error('Download failed', { description: downloadError?.message })
    } finally {
      setDownloading('')
    }
  }

  const maxDaily = useMemo(
    () => Math.max(1, ...(report?.daily ?? []).map((day) => day.revenuePaise)),
    [report],
  )

  return (
    <div className="pb-16">
      <Container className="pt-8">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <Eyebrow rule>Business performance</Eyebrow>
            <h1 className="mt-4 font-display text-4xl text-ink sm:text-5xl">Reports</h1>
            <p className="mt-3 max-w-2xl text-[0.86rem] leading-relaxed text-muted">
              Sales, cakes, customers and estimated profit for a chosen period. Every table can be
              downloaded as CSV for your accountant.
            </p>
          </div>
          <Button variant="outline" icon={RefreshCw} onClick={() => load(range)} loading={loading}>
            Refresh
          </Button>
        </div>

        <div className="mt-6 flex flex-wrap items-end gap-3 rounded-md border border-line/70 bg-paper p-4">
          <Field label="From" htmlFor="report-from" className="w-[10.5rem]">
            <Input
              id="report-from"
              type="date"
              value={range.from}
              onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))}
            />
          </Field>
          <Field label="To" htmlFor="report-to" className="w-[10.5rem]">
            <Input
              id="report-to"
              type="date"
              value={range.to}
              onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))}
            />
          </Field>
          <Button onClick={() => load(range)} loading={loading} className="mb-0.5">
            Apply range
          </Button>
          <div className="mb-0.5 flex flex-wrap gap-1.5">
            {RANGE_PRESETS.map((preset) => (
              <Button
                key={preset.days}
                size="sm"
                variant="ghost"
                onClick={() => applyPreset(preset.days)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <div className="mb-0.5 ml-auto flex flex-wrap gap-2">
            {[
              ['daily', 'Daily sales'],
              ['products', 'Products'],
              ['customers', 'Customers'],
              ['orders', 'Orders'],
            ].map(([type, label]) => (
              <Button
                key={type}
                size="sm"
                variant="outline"
                icon={Download}
                onClick={() => download(type)}
                loading={downloading === type}
              >
                {label} CSV
              </Button>
            ))}
          </div>
        </div>

        {error ? (
          <Notice tone="warning" className="mt-6">
            {error}
          </Notice>
        ) : null}

        {loading && !report ? (
          <div className="mt-10 flex items-center gap-3 text-[0.72rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" /> Building the report
          </div>
        ) : null}

        {report ? (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  label: 'Net sales',
                  value: formatINR(report.summary.revenuePaise),
                  hint: `${report.summary.orders} orders · ${report.summary.itemsSold} items`,
                  icon: TrendingUp,
                },
                {
                  label: 'Collected',
                  value: formatINR(report.summary.collectedPaise),
                  hint: `${formatINR(report.summary.outstandingPaise)} still outstanding`,
                  icon: Wallet,
                },
                {
                  label: 'Average order',
                  value: formatINR(report.summary.averageOrderPaise),
                  hint: `${report.summary.completed} completed · ${report.summary.cancelled} cancelled`,
                  icon: BarChart3,
                },
                {
                  label: 'Customers',
                  value: String(report.summary.customers),
                  hint: `${report.summary.newCustomers} new in this period`,
                  icon: Users,
                },
              ].map((card) => (
                <div key={card.label} className="rounded-md border border-line/70 bg-paper p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">
                      {card.label}
                    </p>
                    <card.icon className="size-4 text-brand" strokeWidth={1.6} />
                  </div>
                  <p className="mt-2 font-display text-2xl tabular-nums text-ink">{card.value}</p>
                  <p className="mt-1 text-[0.68rem] text-muted">{card.hint}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <section className="rounded-md border border-line/70 bg-paper p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-2xl text-ink">Daily sales</h2>
                  <span className="text-[0.66rem] uppercase tracking-[0.14em] text-muted">
                    {formatShortDate(fromISODate(report.range.from))} –{' '}
                    {formatShortDate(fromISODate(report.range.to))}
                  </span>
                </div>
                {report.daily.every((day) => day.revenuePaise === 0) ? (
                  <EmptyState
                    compact
                    icon={BarChart3}
                    title="No sales in this range"
                    description="Try a wider period or check that orders are being placed."
                  />
                ) : (
                  <>
                    <div className="mt-5 flex h-40 items-end gap-1 overflow-hidden">
                      {report.daily.map((day) => (
                        <div
                          key={day.date}
                          className="group relative flex min-w-0 flex-1 flex-col items-center justify-end"
                          title={`${day.date}: ${formatINR(day.revenuePaise)}`}
                        >
                          <span
                            className="w-full rounded-t-sm bg-brand/65 transition-colors group-hover:bg-brand"
                            style={{
                              height: `${Math.max(2, (day.revenuePaise / maxDaily) * 100)}%`,
                            }}
                          />
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex justify-between text-[0.62rem] text-muted">
                      <span>{report.daily[0]?.date}</span>
                      <span>{report.daily.at(-1)?.date}</span>
                    </div>
                  </>
                )}
              </section>

              <section className="rounded-md border border-line/70 bg-paper p-5">
                <h2 className="font-display text-2xl text-ink">Estimated profit</h2>
                <dl className="mt-4 space-y-2 text-[0.78rem]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Net sales</dt>
                    <dd className="tabular-nums text-ink">{formatINR(report.summary.revenuePaise)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Recorded expenses</dt>
                    <dd className="tabular-nums text-ink">
                      − {formatINR(report.summary.expensesPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-line/60 pt-2">
                    <dt className="text-muted">Estimated profit</dt>
                    <dd className="font-display text-xl tabular-nums text-ink">
                      {formatINR(report.summary.estimatedProfitPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Margin</dt>
                    <dd className="tabular-nums text-ink">{report.summary.marginPercent}%</dd>
                  </div>
                </dl>
                <p className="mt-3 text-[0.66rem] leading-relaxed text-muted">{report.note}</p>
              </section>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <section className="rounded-md border border-line/70 bg-paper p-5">
                <h2 className="font-display text-2xl text-ink">Top cakes</h2>
                {report.products.length === 0 ? (
                  <p className="mt-3 text-[0.78rem] text-muted">No cakes sold in this range.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-line/50">
                    {report.products.slice(0, 8).map((product) => (
                      <li key={product.slug} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-[0.8rem] text-ink">{product.name}</p>
                          <p className="text-[0.66rem] text-muted">
                            {product.quantity} sold · {product.orders} orders
                          </p>
                        </div>
                        <span className="shrink-0 text-[0.78rem] tabular-nums text-ink">
                          {formatINR(product.revenuePaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-md border border-line/70 bg-paper p-5">
                <h2 className="font-display text-2xl text-ink">Customers</h2>
                {report.customers.length === 0 ? (
                  <p className="mt-3 text-[0.78rem] text-muted">No customer orders in this range.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-line/50">
                    {report.customers.slice(0, 8).map((customer) => (
                      <li
                        key={customer.customerId ?? customer.phone}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[0.8rem] text-ink">{customer.name}</p>
                          <p className="text-[0.66rem] text-muted">
                            {customer.orders} orders · {customer.phone}
                          </p>
                        </div>
                        <span className="shrink-0 text-[0.78rem] tabular-nums text-ink">
                          {formatINR(customer.spendPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <section className="rounded-md border border-line/70 bg-paper p-5">
                <h2 className="text-[0.66rem] font-medium uppercase tracking-[0.16em] text-muted">
                  Payment mix
                </h2>
                {report.paymentMethods.length === 0 ? (
                  <p className="mt-3 text-[0.76rem] text-muted">No verified payments yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {report.paymentMethods.map((method) => (
                      <li key={method.method} className="flex items-center justify-between gap-3">
                        <Badge tone={method.method === 'CASH' ? 'sand' : 'brand'}>
                          {method.method}
                        </Badge>
                        <span className="text-[0.76rem] tabular-nums text-ink">
                          {formatINR(method.amountPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-md border border-line/70 bg-paper p-5">
                <h2 className="text-[0.66rem] font-medium uppercase tracking-[0.16em] text-muted">
                  Expenses by category
                </h2>
                {report.expenses.categories.length === 0 ? (
                  <p className="mt-3 text-[0.76rem] text-muted">No expenses recorded.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {report.expenses.categories.map((category) => (
                      <li key={category.name} className="flex items-center justify-between gap-3">
                        <span className="truncate text-[0.76rem] text-muted">{category.name}</span>
                        <span className="shrink-0 text-[0.76rem] tabular-nums text-ink">
                          {formatINR(category.amountPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-md border border-line/70 bg-paper p-5">
                <h2 className="text-[0.66rem] font-medium uppercase tracking-[0.16em] text-muted">
                  Order status mix
                </h2>
                <ul className="mt-3 space-y-2">
                  {report.statusMix
                    .filter((row) => row.count > 0)
                    .map((row) => (
                      <li key={row.status} className="flex items-center justify-between gap-3">
                        <span className="text-[0.72rem] capitalize text-muted">
                          {row.status.toLowerCase().replaceAll('_', ' ')}
                        </span>
                        <span className="text-[0.76rem] tabular-nums text-ink">{row.count}</span>
                      </li>
                    ))}
                </ul>
              </section>
            </div>
          </>
        ) : null}
      </Container>
    </div>
  )
}
