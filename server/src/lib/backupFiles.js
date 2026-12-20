/**
 * Pure helpers for platform PostgreSQL backups: file naming, archive TOC
 * parsing, connection descriptions, retention and the schedule clock. Keeping
 * these free of child processes and Prisma lets the rules be tested without a
 * database or a PostgreSQL install.
 */

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

/** A usable archive must contain the tables the app cannot boot without. */
export const REQUIRED_TABLES = [
  'shops',
  'users',
  'plans',
  'subscriptions',
  'orders',
  'products',
]

/** Key tables whose row counts are captured with every archive. */
export const COUNTED_TABLES = ['shops', 'users', 'plans', 'orders', 'products']

export const HOUR_MS = 60 * 60 * 1000

function pad(value) {
  return String(value).padStart(2, '0')
}

function stamp(date) {
  const value = new Date(date)
  return [
    value.getUTCFullYear(),
    pad(value.getUTCMonth() + 1),
    pad(value.getUTCDate()),
    '-',
    pad(value.getUTCHours()),
    pad(value.getUTCMinutes()),
    pad(value.getUTCSeconds()),
  ].join('')
}

/**
 * Names are generated server-side and never reused, so a download can only ever
 * resolve to an archive the platform itself wrote.
 */
export function backupFilename(date = new Date(), suffix = '00000000') {
  const clean = String(suffix ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || '00000000'
  return `atelier-${stamp(date)}-${clean}.dump`
}

// `TABLE` entries carry a namespace and table name; `TABLE DATA` entries must
// not be mistaken for tables, so both tokens are required.
const TOC_LINE = /^\s*\d+;\s+\d+\s+\d+\s+TABLE\s+(?!DATA\b)(\S+)\s+(\S+)\s+/

/**
 * `pg_restore --list` prints a TOC where table entries look like:
 *   211; 1259 16391 TABLE public shops postgres
 * Only plain TABLE entries are collected; TABLE DATA, sequences and views are
 * not needed to prove the archive is restorable.
 */
export function parseDumpToc(stdout) {
  const tables = new Set()
  for (const line of String(stdout ?? '').split(/\r?\n/)) {
    const match = TOC_LINE.exec(line)
    if (match) tables.add(`${match[1]}.${match[2]}`)
  }
  const list = [...tables].sort()
  return { tables: list, tableCount: list.length }
}

export function missingRequiredTables(tables, required = REQUIRED_TABLES) {
  const present = new Set(tables ?? [])
  return required.filter((table) => !present.has(table) && !present.has(`public.${table}`))
}

export function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

/**
 * Splits a PostgreSQL URL into connection arguments plus a password that is
 * passed through the child environment, never through argv.
 */
export function parseDatabaseUrl(value) {
  let url
  try {
    url = new URL(String(value ?? ''))
  } catch {
    return null
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) return null

  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (!database) return null

  return {
    host: url.hostname || 'localhost',
    port: url.port || '5432',
    user: decodeURIComponent(url.username || 'postgres'),
    password: decodeURIComponent(url.password || ''),
    database,
    sslmode: url.searchParams.get('sslmode') || '',
  }
}

/** Connection arguments for pg_dump/pg_restore/psql, minus the password. */
export function connectionArgs(connection, { database } = {}) {
  return [
    '-h',
    String(connection.host),
    '-p',
    String(connection.port),
    '-U',
    String(connection.user),
    '-d',
    String(database ?? connection.database),
  ]
}

export function childEnvironment(connection) {
  return {
    ...process.env,
    ...(connection.password ? { PGPASSWORD: connection.password } : {}),
    ...(connection.sslmode ? { PGSSLMODE: connection.sslmode } : {}),
    PGCONNECT_TIMEOUT: '15',
  }
}

/** A scratch database name that is safe to interpolate into SQL. */
export function restoreDatabaseName(now = new Date(), suffix = '000000') {
  const clean = String(suffix ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || '000000'
  return `atelier_restore_${stamp(now).replace('-', '_')}_${clean}`.toLowerCase()
}

/**
 * Retention keeps the newest completed archives. Expired rows are returned so
 * the caller can delete files and keep the history in the database.
 */
export function retentionOverflow(backups, keep) {
  const limit = Math.max(1, Number(keep) || 1)
  return [...(backups ?? [])]
    .filter((backup) => backup.status === 'COMPLETED')
    .sort(
      (a, b) =>
        new Date(b.completedAt ?? b.startedAt).getTime() -
        new Date(a.completedAt ?? a.startedAt).getTime(),
    )
    .slice(limit)
}

export function scheduleDue({ lastCompletedAt = null, intervalHours = 24, now = new Date() } = {}) {
  const hours = Number(intervalHours) || 0
  if (hours <= 0) return false
  if (!lastCompletedAt) return true
  const last = new Date(lastCompletedAt)
  if (Number.isNaN(last.getTime())) return true
  return new Date(now).getTime() - last.getTime() >= hours * HOUR_MS
}

export function nextScheduleAt({ lastCompletedAt = null, intervalHours = 24 } = {}) {
  const hours = Number(intervalHours) || 0
  if (hours <= 0) return null
  if (!lastCompletedAt) return new Date()
  return new Date(new Date(lastCompletedAt).getTime() + hours * HOUR_MS)
}

/** Turns an execFile failure into the most useful one-line message. */
export function commandErrorMessage(error) {
  const stderr = String(error?.stderr ?? '').trim()
  if (stderr) return stderr.split(/\r?\n/).slice(-3).join(' ')
  if (error?.code === 'ENOENT') {
    return `The PostgreSQL client tool "${error.path ?? 'pg_dump'}" is not installed or not on PATH.`
  }
  return error?.message || 'The backup command failed.'
}
