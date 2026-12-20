import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileClock,
  Loader2,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { Badge } from '../design-system/components/badges/Badge'
import { Button } from '../design-system/components/buttons/Button'
import { EmptyState } from '../design-system/components/feedback/EmptyState'
import { Notice } from '../design-system/components/feedback/Notice'
import { Dialog } from '../design-system/components/overlays/Dialog'
import { Container } from '../design-system/components/layout/Container'
import { Eyebrow } from '../design-system/components/typography/Eyebrow'
import { cn } from '../design-system/utilities/cn'
import { usePlatformAuth } from './PlatformAuthContext'
import { platformApi } from './lib/platformApi'
import { formatPlatformDate, Stat, Th } from './components/PlatformUi'

const PAGE_SIZE = 15

const BACKUP_STATUS = {
  COMPLETED: { label: 'Complete', tone: 'success' },
  RUNNING: { label: 'Running', tone: 'warning' },
  FAILED: { label: 'Failed', tone: 'danger' },
  EXPIRED: { label: 'Pruned', tone: 'neutral' },
}

const CHECK_STATUS = {
  VALID: { label: 'Verified', tone: 'success' },
  INVALID: { label: 'Failed', tone: 'danger' },
  UNVERIFIED: { label: 'Not checked', tone: 'outline' },
}

const LOG_TONE = {
  error: 'text-danger',
  warning: 'text-warning',
  debug: 'text-muted',
  info: 'text-ink',
}

function formatBytes(bytes) {
  const value = Number(bytes ?? 0)
  if (!value) return '—'
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${value} B`
}

function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function relativeDay(value) {
  if (!value) return 'not scheduled'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const hours = Math.round((date.getTime() - Date.now()) / 3_600_000)
  if (hours <= 0) return 'due now'
  if (hours < 24) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`
  const days = Math.round(hours / 24)
  return `in ${days} ${days === 1 ? 'day' : 'days'}`
}

function StatusBadge({ map, status }) {
  const meta = map[status] ?? { label: status, tone: 'neutral' }
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  )
}

export function PlatformBackupsPage() {
  const { canManage, role } = usePlatformAuth()
  const isOwner = role === 'OWNER'

  const [backups, setBackups] = useState([])
  const [schedule, setSchedule] = useState(null)
  const [archive, setArchive] = useState(null)
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState('')

  const [logsOpen, setLogsOpen] = useState(false)
  const [logsLoading, setLogsLoading] = useState(false)
  const [logsFor, setLogsFor] = useState(null)
  const [logs, setLogs] = useState([])

  const [confirmDelete, setConfirmDelete] = useState(null)

  const load = useCallback(async (nextPage = page) => {
    setLoading(true)
    setError('')
    try {
      const result = await platformApi.listBackups({ page: nextPage, limit: PAGE_SIZE })
      setBackups(result.backups)
      setSchedule(result.schedule)
      setArchive(result.archive)
      setMeta(result.meta ?? { page: nextPage, pages: 1, total: result.backups.length })
    } catch (loadError) {
      setError(loadError?.message || 'Backups could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => {
    load(page)
  }, [load, page])

  const lastCompleted = backups.find((backup) => backup.status === 'COMPLETED') ?? null
  const lastValidated = backups.find((backup) => backup.validatedAt) ?? null
  const lastRestored = backups.find((backup) => backup.restoredAt) ?? null

  function replaceBackup(next) {
    if (!next) return
    setBackups((current) => current.map((item) => (item.id === next.id ? next : item)))
  }

  async function handleCreate() {
    setCreating(true)
    setError('')
    setFeedback('')
    try {
      const backup = await platformApi.createBackup()
      setFeedback(
        `Archive ${backup.filename} written (${formatBytes(backup.sizeBytes)} across ${backup.tableCount ?? '—'} tables).`,
      )
      setPage(1)
      await load(1)
    } catch (createError) {
      setError(createError?.message || 'The backup did not complete.')
      await load(page)
    } finally {
      setCreating(false)
    }
  }

  async function handleValidate(backup) {
    setBusyId(backup.id)
    setError('')
    setFeedback('')
    try {
      const next = await platformApi.validateBackup(backup.id)
      replaceBackup(next)
      setFeedback(
        next.validationStatus === 'VALID'
          ? `${next.filename} verified: table of contents and checksum match.`
          : `${next.filename} failed validation: ${next.validationDetail?.error ?? 'see the logs'}.`,
      )
    } catch (validateError) {
      setError(validateError?.message || 'The archive could not be validated.')
    } finally {
      setBusyId('')
    }
  }

  async function handleRestoreCheck(backup) {
    setBusyId(backup.id)
    setError('')
    setFeedback('')
    try {
      const next = await platformApi.checkBackupRestore(backup.id)
      replaceBackup(next)
      setFeedback(
        next.restoreStatus === 'VALID'
          ? `Restore drill passed for ${next.filename}: ${next.restoreDetail?.tableCount ?? 0} tables and key row counts match.`
          : `Restore drill finished with problems: ${next.restoreDetail?.error ?? 'row counts differ'}.`,
      )
    } catch (restoreError) {
      setError(restoreError?.message || 'The restore drill could not run.')
    } finally {
      setBusyId('')
    }
  }

  async function handleDownload(backup) {
    setBusyId(backup.id)
    setError('')
    setFeedback('')
    try {
      const { blob, filename } = await platformApi.downloadBackup(backup.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setFeedback(`Downloaded ${filename}.`)
      await load(page)
    } catch (downloadError) {
      setError(downloadError?.message || 'The archive could not be downloaded.')
    } finally {
      setBusyId('')
    }
  }

  async function handleOpenLogs(backup) {
    setLogsOpen(true)
    setLogsLoading(true)
    setLogsFor(backup)
    setLogs([])
    try {
      const result = await platformApi.backupLogs(backup.id)
      setLogs(result.logs)
      if (result.backup) setLogsFor(result.backup)
    } catch (logsError) {
      setError(logsError?.message || 'The backup logs could not be loaded.')
      setLogsOpen(false)
    } finally {
      setLogsLoading(false)
    }
  }

  async function handleDelete() {
    if (!confirmDelete) return
    const backup = confirmDelete
    setBusyId(backup.id)
    setError('')
    setFeedback('')
    try {
      const next = await platformApi.deleteBackup(backup.id)
      replaceBackup(next)
      setFeedback(`Removed the archive file for ${next.filename}. Its history is kept.`)
      setConfirmDelete(null)
    } catch (deleteError) {
      setError(deleteError?.message || 'The archive could not be removed.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <Container className="space-y-8">
      <header className="flex flex-col gap-6 border-b border-line/60 pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <Eyebrow>Platform · Backups</Eyebrow>
          <h1 className="mt-4 font-display text-4xl leading-[1.05] tracking-tight text-ink sm:text-[2.9rem]">
            Recovery you can prove
          </h1>
          <p className="mt-4 text-[0.86rem] leading-relaxed text-muted">
            PostgreSQL archives in custom format, held on the API server. Validation checks the
            archive&apos;s checksum and table of contents, and a restore drill loads it into a
            scratch database without touching live data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => load(page)}>
            Refresh
          </Button>
          {canManage ? (
            <Button
              size="sm"
              icon={Archive}
              loading={creating}
              onClick={handleCreate}
              disabled={creating}
            >
              {creating ? 'Backing up…' : 'New backup'}
            </Button>
          ) : null}
        </div>
      </header>

      {error ? (
        <Notice tone="warning" title="That did not go through">
          {error}
        </Notice>
      ) : null}
      {feedback ? <Notice tone="success">{feedback}</Notice> : null}

      <section className="rounded-md border border-line/70 bg-paper px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 items-center justify-center rounded-full bg-sand/60 text-brand">
              <FileClock className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[0.8rem] text-ink">
                {schedule?.enabled
                  ? `Automatic backup every ${schedule.intervalHours} hours`
                  : 'Automatic backups are switched off'}
              </p>
              <p className="mt-0.5 text-[0.66rem] text-muted">
                {schedule?.enabled
                  ? `Next ${relativeDay(schedule.nextDueAt)} · keeping the newest ${schedule.retention} completed archives`
                  : 'Set BACKUP_SCHEDULE_HOURS on the API server to enable them. Manual backups still work.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[0.62rem] uppercase tracking-[0.14em] text-muted">
            <Database className="size-3.5" aria-hidden="true" />
            {archive?.completed ?? 0} archived · {formatBytes(archive?.sizeBytes)}
          </div>
        </div>
      </section>

      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Last backup"
          value={lastCompleted ? formatPlatformDate(lastCompleted.completedAt) : 'None yet'}
          hint={
            lastCompleted
              ? `${lastCompleted.kind === 'SCHEDULED' ? 'Scheduled' : 'Manual'} · ${formatBytes(lastCompleted.sizeBytes)}`
              : 'Create the first archive'
          }
          tone={lastCompleted ? 'success' : 'warning'}
        />
        <Stat
          label="Archives kept"
          value={archive?.completed ?? 0}
          hint={`${formatBytes(archive?.sizeBytes)} on disk · ${meta.total} in history`}
        />
        <Stat
          label="Last validation"
          value={lastValidated ? formatPlatformDate(lastValidated.validatedAt) : 'Not checked'}
          hint={
            lastValidated
              ? `${lastValidated.validationStatus === 'VALID' ? 'Passed' : 'Failed'} · ${lastValidated.filename}`
              : 'Run a validation on any archive'
          }
          tone={
            lastValidated
              ? lastValidated.validationStatus === 'VALID'
                ? 'success'
                : 'danger'
              : 'ink'
          }
        />
        <Stat
          label="Last restore drill"
          value={lastRestored ? formatPlatformDate(lastRestored.restoredAt) : 'Not run'}
          hint={
            lastRestored
              ? `${lastRestored.restoreStatus === 'VALID' ? 'Passed' : 'Failed'} · loaded into a scratch database`
              : 'Prove an archive restores'
          }
          tone={
            lastRestored
              ? lastRestored.restoreStatus === 'VALID'
                ? 'success'
                : 'danger'
              : 'ink'
          }
        />
      </dl>

      <section className="overflow-hidden rounded-md border border-line/70 bg-paper">
        {loading && !backups.length ? (
          <div className="flex items-center gap-3 px-5 py-12 text-[0.7rem] uppercase tracking-[0.18em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Reading the archive history
          </div>
        ) : backups.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[64rem] text-left text-[0.78rem]">
                <thead>
                  <tr className="border-b border-line/60">
                    <Th>Archive</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Size</Th>
                    <Th>Contents</Th>
                    <Th>Validated</Th>
                    <Th>Restore drill</Th>
                    <Th className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((backup) => {
                    const busy = busyId === backup.id
                    const canUse = backup.status === 'COMPLETED'
                    return (
                      <tr
                        key={backup.id}
                        className="border-b border-line/40 align-top last:border-0"
                      >
                        <td className="px-4 py-3">
                          <p className="break-all text-[0.72rem] text-ink">{backup.filename}</p>
                          <p className="mt-1 text-[0.62rem] text-muted">
                            {backup.kind === 'SCHEDULED' ? 'Scheduled' : 'Manual'} ·{' '}
                            {formatDateTime(backup.startedAt)}
                            {backup.durationMs ? ` · ${(backup.durationMs / 1000).toFixed(1)}s` : ''}
                          </p>
                          {backup.error ? (
                            <p className="mt-1 max-w-[22rem] text-[0.62rem] leading-relaxed text-danger">
                              {backup.error}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge map={BACKUP_STATUS} status={backup.status} />
                          {backup.downloadCount ? (
                            <p className="mt-1 text-[0.6rem] text-muted">
                              Downloaded {backup.downloadCount}×
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">
                          {formatBytes(backup.sizeBytes)}
                          {backup.checksumSha256 ? (
                            <p className="mt-1 text-[0.58rem] uppercase tracking-[0.1em] text-muted">
                              SHA {backup.checksumSha256.slice(0, 10)}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-[0.68rem] text-muted">
                          <p>{backup.tableCount ? `${backup.tableCount} tables` : '—'}</p>
                          {backup.rowCounts?.shops != null ? (
                            <p className="mt-1">
                              {backup.rowCounts.shops} shops · {backup.rowCounts.orders ?? 0} orders
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge map={CHECK_STATUS} status={backup.validationStatus} />
                          <p className="mt-1 text-[0.6rem] text-muted">
                            {backup.validatedAt ? formatPlatformDate(backup.validatedAt) : 'Never'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge map={CHECK_STATUS} status={backup.restoreStatus} />
                          <p className="mt-1 text-[0.6rem] text-muted">
                            {backup.restoredAt ? formatPlatformDate(backup.restoredAt) : 'Never'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isOwner && canUse ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                icon={Download}
                                loading={busy}
                                onClick={() => handleDownload(backup)}
                              >
                                Download
                              </Button>
                            ) : null}
                            {canUse ? (
                              <Button
                                size="sm"
                                variant="outline"
                                icon={ShieldCheck}
                                disabled={busy}
                                onClick={() => handleValidate(backup)}
                              >
                                Validate
                              </Button>
                            ) : null}
                            {canManage && canUse ? (
                              <Button
                                size="sm"
                                variant="outline"
                                icon={PlayCircle}
                                disabled={busy}
                                onClick={() => handleRestoreCheck(backup)}
                              >
                                Restore drill
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={FileClock}
                              onClick={() => handleOpenLogs(backup)}
                            >
                              Logs
                            </Button>
                            {isOwner && backup.status !== 'RUNNING' ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                icon={Trash2}
                                disabled={busy}
                                onClick={() => setConfirmDelete(backup)}
                              >
                                Remove
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/50 px-4 py-3">
              <p className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">
                {meta.total} {meta.total === 1 ? 'archive' : 'archives'} · page {meta.page} of{' '}
                {meta.pages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={ChevronLeft}
                  disabled={meta.page <= 1 || loading}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  trailingIcon={ChevronRight}
                  disabled={meta.page >= meta.pages || loading}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="px-5 py-10">
            <EmptyState
              icon={Archive}
              title="No archives yet"
              description={
                canManage
                  ? 'Create a backup to get a restorable PostgreSQL archive with a checksum and row counts.'
                  : 'A platform owner or admin has not created a backup yet.'
              }
            />
          </div>
        )}
      </section>

      <p className="flex items-start gap-2 text-[0.62rem] leading-relaxed text-muted">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Archives contain every bakery&apos;s data. Only a platform owner can download or remove
          them, and each download is written to the audit trail. Restore drills create and drop a
          temporary database; they never modify the live schema or data.
        </span>
      </p>

      <Dialog
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        title={logsFor ? `Logs · ${logsFor.filename}` : 'Backup logs'}
        description="Every dump, validation and restore step, in order."
        size="lg"
        bodyClassName="px-6 py-5"
        footer={
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" onClick={() => setLogsOpen(false)}>
              Close
            </Button>
          </div>
        }
      >
        {logsLoading ? (
          <div className="flex items-center gap-3 px-1 py-8 text-[0.68rem] uppercase tracking-[0.16em] text-muted">
            <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
            Loading logs
          </div>
        ) : logs.length ? (
          <ol className="space-y-3">
            {logs.map((log) => (
              <li key={log.id} className="flex gap-3">
                <span
                  className={cn(
                    'mt-1 size-1.5 shrink-0 rounded-full',
                    log.level === 'error'
                      ? 'bg-danger'
                      : log.level === 'warning'
                        ? 'bg-warning'
                        : 'bg-brand/60',
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[0.56rem] uppercase tracking-[0.16em] text-muted">
                    {log.step} · {formatDateTime(log.createdAt)}
                  </p>
                  <p className={cn('mt-0.5 text-[0.74rem] leading-relaxed', LOG_TONE[log.level] ?? 'text-ink')}>
                    {log.message}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState
            icon={CheckCircle2}
            title="No log lines"
            description="This archive has no recorded steps."
          />
        )}
      </Dialog>

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Remove this archive?"
        description="The file is deleted from the server and the row is marked pruned. Logs and audit history stay."
        size="sm"
        bodyClassName="px-6 py-5"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
              Keep archive
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={Trash2}
              loading={Boolean(busyId)}
              onClick={handleDelete}
            >
              Remove archive
            </Button>
          </div>
        }
      >
        {confirmDelete ? (
          <p className="text-[0.78rem] leading-relaxed text-muted">
            <span className="text-ink">{confirmDelete.filename}</span> is the only copy of that point
            in time. Keep at least one recent archive before removing this one.
          </p>
        ) : null}
      </Dialog>
    </Container>
  )
}
