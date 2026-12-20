import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { stat } from 'node:fs/promises'
import {
  REQUIRED_TABLES,
  backupFilename,
  connectionArgs,
  missingRequiredTables,
  nextScheduleAt,
  parseDatabaseUrl,
  parseDumpToc,
  restoreDatabaseName,
  retentionOverflow,
  scheduleDue,
} from '../src/lib/backupFiles.js'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL
  process.env.JWT_ACCESS_SECRET ||= 'backup-tests-access-secret-000001'
  process.env.JWT_REFRESH_SECRET ||= 'backup-tests-refresh-secret-00001'
  // Never write archives into the working tree during tests.
  process.env.BACKUP_DIR = path.join(tmpdir(), `atelier-backup-tests-${randomUUID().slice(0, 8)}`)
}

test('archive names are timestamped, unique and path-safe', () => {
  const name = backupFilename(new Date('2026-11-12T09:30:05.000Z'), 'a1b2c3d4')
  assert.equal(name, 'atelier-20261112-093005-a1b2c3d4.dump')
  assert.match(name, /^[a-z0-9.-]+$/)

  const cleaned = backupFilename(new Date('2026-01-02T03:04:05.000Z'), '../../etc/passwd')
  assert.equal(cleaned, 'atelier-20260102-030405-etcpasswd.dump')
  assert.equal(cleaned.includes('/'), false)
})

test('the dump TOC exposes only tables and flags missing core tables', () => {
  const stdout = [
    ';',
    '; Archive created at 2026-11-12 09:30:05 UTC',
    ';     dbname: atelier',
    ';',
    '; Selected TOC Entries:',
    ';',
    '211; 1259 16391 TABLE public shops postgres',
    '212; 1259 16392 TABLE public users postgres',
    '213; 1259 16393 TABLE public orders postgres',
    '224; 0 0 TABLE DATA public shops postgres',
    '225; 0 0 SEQUENCE public orders_id_seq postgres',
    '226; 1259 16394 TABLE public plans postgres',
    '227; 1259 16395 TABLE public subscriptions postgres',
    '228; 1259 16396 TABLE public products postgres',
  ].join('\n')

  const toc = parseDumpToc(stdout)
  assert.equal(toc.tableCount, REQUIRED_TABLES.length)
  assert.deepEqual(missingRequiredTables(toc.tables), [])
  assert.deepEqual(
    missingRequiredTables(['public.shops', 'public.users']),
    ['plans', 'subscriptions', 'orders', 'products'],
  )
  assert.deepEqual(parseDumpToc(''), { tables: [], tableCount: 0 })
})

test('connection details keep the password out of argv', () => {
  const connection = parseDatabaseUrl(
    'postgresql://atelier:p%40ss%20word@db.example.com:6543/atelier_test?sslmode=require',
  )
  assert.equal(connection.host, 'db.example.com')
  assert.equal(connection.port, '6543')
  assert.equal(connection.user, 'atelier')
  assert.equal(connection.password, 'p@ss word')
  assert.equal(connection.database, 'atelier_test')
  assert.equal(connection.sslmode, 'require')

  const args = connectionArgs(connection, { database: 'atelier_restore_1' })
  assert.equal(args.join(' ').includes('pass'), false)
  assert.equal(args.join(' ').includes('atelier_restore_1'), true)

  assert.equal(parseDatabaseUrl('mysql://nope'), null)
  assert.equal(parseDatabaseUrl('not a url'), null)
})

test('scratch restore databases are lower-case identifiers', () => {
  const name = restoreDatabaseName(new Date('2026-11-12T09:30:05.000Z'), 'AB12cd34')
  assert.equal(name, 'atelier_restore_20261112_093005_ab12cd34')
  assert.match(name, /^[a-z0-9_]+$/)
  assert.match(restoreDatabaseName(new Date(), '../../drop'), /^[a-z0-9_]+$/)
})

test('retention keeps the newest completed archives only', () => {
  const backups = [
    { id: 'a', status: 'COMPLETED', completedAt: new Date('2026-11-01') },
    { id: 'b', status: 'COMPLETED', completedAt: new Date('2026-11-03') },
    { id: 'c', status: 'COMPLETED', completedAt: new Date('2026-11-02') },
    { id: 'd', status: 'FAILED', startedAt: new Date('2026-11-04') },
    { id: 'e', status: 'EXPIRED', completedAt: new Date('2026-10-01') },
  ]

  assert.deepEqual(
    retentionOverflow(backups, 2).map((backup) => backup.id),
    ['a'],
  )
  assert.deepEqual(retentionOverflow(backups, 5), [])
  // A retention of zero still keeps one archive; pruning everything would
  // leave the platform with no recovery point.
  assert.equal(retentionOverflow(backups, 0).length, 2)
})

test('the schedule clock only runs when an interval is configured', () => {
  const now = new Date('2026-11-12T12:00:00.000Z')
  assert.equal(scheduleDue({ lastCompletedAt: null, intervalHours: 24, now }), true)
  assert.equal(
    scheduleDue({ lastCompletedAt: new Date('2026-11-11T13:00:00.000Z'), intervalHours: 24, now }),
    false,
  )
  assert.equal(
    scheduleDue({ lastCompletedAt: new Date('2026-11-11T11:00:00.000Z'), intervalHours: 24, now }),
    true,
  )
  assert.equal(scheduleDue({ lastCompletedAt: null, intervalHours: 0, now }), false)
  assert.equal(
    nextScheduleAt({ lastCompletedAt: new Date('2026-11-11T12:00:00.000Z'), intervalHours: 24 }).toISOString(),
    '2026-11-12T12:00:00.000Z',
  )
  assert.equal(nextScheduleAt({ intervalHours: 0 }), null)
})

const skip = TEST_DATABASE_URL
  ? false
  : 'Set TEST_DATABASE_URL to a migrated, seeded database to run backup API checks.'

test('archives are created, validated, downloaded, restored and retired', { skip }, async (t) => {
  const [{ default: request }, { default: app }, { prisma }] = await Promise.all([
    import('supertest'),
    import('../src/app.js'),
    import('../src/db/prisma.js'),
  ])

  async function login(email) {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'Platform@12345' })
    assert.equal(response.status, 200, `${email} should sign in: ${response.text}`)
    return response.body.data.accessToken
  }

  const ownerToken = await login('admin@cakeatelier.test')
  const supportToken = await login('support@cakeatelier.test')
  const ownerAuth = { Authorization: `Bearer ${ownerToken}` }
  const supportAuth = { Authorization: `Bearer ${supportToken}` }

  let backup = null

  await t.test('requires a platform session and manage rights', async () => {
    assert.equal((await request(app).get('/api/v1/platform/backups')).status, 401)

    const denied = await request(app).post('/api/v1/platform/backups').set(supportAuth)
    assert.equal(denied.status, 403)
    assert.equal(denied.body.error.code, 'FORBIDDEN')
  })

  await t.test('creates a complete archive with a checksum and row counts', async () => {
    const response = await request(app).post('/api/v1/platform/backups').set(ownerAuth)
    assert.equal(response.status, 201, response.text)
    backup = response.body.data.backup
    assert.equal(backup.status, 'COMPLETED')
    assert.equal(backup.kind, 'MANUAL')
    assert.equal(backup.databaseName, parseDatabaseUrl(TEST_DATABASE_URL).database)
    assert.ok(backup.sizeBytes > 0)
    assert.match(backup.checksumSha256, /^[a-f0-9]{64}$/)
    assert.ok(backup.tableCount >= REQUIRED_TABLES.length)
    assert.equal(backup.downloadable, true)
    assert.equal(backup.error, null)

    const counts = backup.rowCounts
    assert.equal(counts.shops, await prisma.shop.count())
    assert.equal(counts.users, await prisma.user.count())
  })

  await t.test('lists the archive with schedule and storage totals', async () => {
    const response = await request(app).get('/api/v1/platform/backups').set(supportAuth)
    assert.equal(response.status, 200, response.text)
    const { backups, schedule, archive } = response.body.data
    assert.ok(backups.some((item) => item.id === backup.id))
    assert.equal(schedule.enabled, true)
    assert.equal(schedule.intervalHours, 24)
    assert.equal(archive.completed >= 1, true)
    assert.ok(archive.sizeBytes >= backup.sizeBytes)
  })

  await t.test('writes step logs and validates the archive', async () => {
    const logsBefore = await request(app)
      .get(`/api/v1/platform/backups/${backup.id}/logs`)
      .set(supportAuth)
    assert.equal(logsBefore.status, 200, logsBefore.text)
    const steps = logsBefore.body.data.logs.map((log) => log.step)
    assert.ok(steps.includes('start'))
    assert.ok(steps.includes('complete'))

    const validated = await request(app)
      .post(`/api/v1/platform/backups/${backup.id}/validate`)
      .set(supportAuth)
    assert.equal(validated.status, 200, validated.text)
    const checked = validated.body.data.backup
    assert.equal(checked.validationStatus, 'VALID')
    assert.equal(checked.validationDetail.checksumMatches, true)
    assert.deepEqual(checked.validationDetail.missingTables, [])
    assert.ok(checked.validationDetail.tableCount >= REQUIRED_TABLES.length)
    backup = checked
  })

  await t.test('downloads the archive for an owner only', async () => {
    const denied = await request(app)
      .get(`/api/v1/platform/backups/${backup.id}/download`)
      .set(supportAuth)
    assert.equal(denied.status, 403)

    const response = await request(app)
      .get(`/api/v1/platform/backups/${backup.id}/download`)
      .set(ownerAuth)
      .buffer(true)
      .parse(binaryParser)
    assert.equal(response.status, 200, response.text)
    assert.equal(response.headers['content-type'], 'application/octet-stream')
    assert.match(response.headers['content-disposition'], /attachment/)
    assert.equal(Number(response.headers['content-length']), backup.sizeBytes)
    assert.equal(response.body.length, backup.sizeBytes)

    const reloaded = await prisma.platformBackup.findUnique({ where: { id: backup.id } })
    assert.equal(reloaded.downloadCount, 1)
    assert.ok(reloaded.lastDownloadedAt)
  })

  await t.test('restores into a scratch database and verifies row counts', async () => {
    const response = await request(app)
      .post(`/api/v1/platform/backups/${backup.id}/restore-check`)
      .set(ownerAuth)
    assert.equal(response.status, 200, response.text)
    const checked = response.body.data.backup
    assert.equal(checked.restoreStatus, 'VALID', JSON.stringify(checked.restoreDetail))
    assert.ok(checked.restoreDetail.tableCount >= REQUIRED_TABLES.length)
    assert.deepEqual(checked.restoreDetail.counts, checked.rowCounts)
    assert.deepEqual(checked.restoreDetail.mismatches, [])
    assert.equal(checked.validationStatus, 'VALID')
    backup = checked

    // The scratch database is removed again, so nothing is left behind.
    const leftovers = await prisma.$queryRawUnsafe(
      `SELECT datname FROM pg_database WHERE datname = '${checked.restoreDetail.database}'`,
    )
    assert.deepEqual(leftovers, [])
  })

  await t.test('retires the archive without losing its history', async () => {
    const removed = await request(app)
      .delete(`/api/v1/platform/backups/${backup.id}`)
      .set(ownerAuth)
    assert.equal(removed.status, 200, removed.text)
    assert.equal(removed.body.data.backup.status, 'EXPIRED')
    assert.equal(removed.body.data.backup.downloadable, false)

    const filename = removed.body.data.backup.filename
    await assert.rejects(stat(path.join(process.env.BACKUP_DIR, filename)))

    const lateValidate = await request(app)
      .post(`/api/v1/platform/backups/${backup.id}/validate`)
      .set(ownerAuth)
    assert.equal(lateValidate.status, 409)
    assert.equal(lateValidate.body.error.code, 'BACKUP_EXPIRED')

    const lateDownload = await request(app)
      .get(`/api/v1/platform/backups/${backup.id}/download`)
      .set(ownerAuth)
    assert.equal(lateDownload.status, 409)
  })
})

function binaryParser(response, callback) {
  response.setEncoding('binary')
  let data = ''
  response.on('data', (chunk) => {
    data += chunk
  })
  response.on('end', () => callback(null, Buffer.from(data, 'binary')))
}

