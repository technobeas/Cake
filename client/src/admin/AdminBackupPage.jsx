import { useEffect, useState } from 'react'
import { Database, Download, Loader2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '../design-system/components/buttons/Button'
import { Notice } from '../design-system/components/feedback/Notice'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { useAdminAuth } from './AdminAuthContext'
import { adminApi } from './lib/adminApi'

const COUNT_LABELS = {
  products: 'Cakes',
  categories: 'Categories',
  orders: 'Orders',
  customers: 'Customers',
  customRequests: 'Custom requests',
  coupons: 'Coupons',
  ingredients: 'Ingredients',
  recipes: 'Recipes',
  expenses: 'Expenses',
  pickupWindows: 'Pickup windows',
  deliveryZones: 'Delivery zones',
}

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

export function AdminBackupPage() {
  const { can, user } = useAdminAuth()
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    adminApi
      .getBackupSummary()
      .then((result) => {
        if (active) setSummary(result)
      })
      .catch((loadError) => {
        if (active) setError(loadError?.message || 'The export summary could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function download() {
    setDownloading(true)
    try {
      const { blob, filename } = await adminApi.downloadBackupExport()
      saveBlob(blob, filename)
      toast.success('Bakery export downloaded', { description: filename })
    } catch (downloadError) {
      toast.error('Export failed', { description: downloadError?.message })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="pb-16">
      <Container className="pt-8">
        <div className="max-w-3xl">
          <Eyebrow rule>Recovery & portability</Eyebrow>
          <h1 className="mt-4 font-display text-4xl text-ink sm:text-5xl">Backup & export</h1>
          <p className="mt-3 text-[0.86rem] leading-relaxed text-muted">
            Download a complete, portable copy of this bakery: catalogue, orders, customers,
            scheduling, inventory and expenses. Keep it somewhere safe before a large change.
          </p>
        </div>

        {error ? (
          <Notice tone="warning" className="mt-6 max-w-3xl">
            {error}
          </Notice>
        ) : null}

        <section className="mt-7 max-w-3xl rounded-md border border-line/70 bg-paper p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
              <Database className="size-5" strokeWidth={1.6} />
            </span>
            <div>
              <h2 className="font-display text-2xl text-ink">Bakery data export</h2>
              <p className="mt-1 text-[0.78rem] leading-relaxed text-muted">
                A JSON file owned by {summary?.shop?.name ?? 'this bakery'}. It contains no
                passwords, sessions or platform billing records.
              </p>
            </div>
          </div>

          {loading ? (
            <p className="mt-5 flex items-center gap-2 text-[0.7rem] uppercase tracking-[0.16em] text-muted">
              <Loader2 className="size-3.5 animate-spin text-brand" /> Checking export contents
            </p>
          ) : summary ? (
            <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(COUNT_LABELS).map(([key, label]) => (
                <div key={key} className="rounded-sm bg-sand/30 px-3 py-2.5">
                  <dt className="text-[0.58rem] uppercase tracking-[0.12em] text-muted">{label}</dt>
                  <dd className="mt-1 font-display text-xl tabular-nums text-ink">
                    {summary.counts?.[key] ?? 0}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button
              icon={Download}
              onClick={download}
              loading={downloading}
              disabled={!can('settings.manage')}
            >
              Download JSON export
            </Button>
            <span className="flex items-center gap-1.5 text-[0.68rem] text-muted">
              <ShieldCheck className="size-3.5 text-success" />
              Available to owners and managers with settings access.
            </span>
          </div>
          {!can('settings.manage') ? (
            <p className="mt-2 text-[0.68rem] text-muted">
              Your role can view this page but cannot download the full export. Ask the owner.
            </p>
          ) : null}
        </section>

        <section className="mt-4 max-w-3xl rounded-md border border-line/70 bg-sand/20 p-5 text-[0.78rem] leading-relaxed text-muted">
          <h2 className="font-display text-xl text-ink">What this is not</h2>
          <p className="mt-2">
            This is a portable business export, not an in-place database restore. Platform-wide
            PostgreSQL archives and restore drills live in the platform console. For a migration,
            keep both the JSON export and a current platform backup.
          </p>
          <p className="mt-2">
            Signed in as {user?.name ?? 'studio team'}. Downloads are generated on demand and are
            never emailed automatically.
          </p>
        </section>
      </Container>
    </div>
  )
}
