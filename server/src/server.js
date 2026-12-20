import { createServer } from 'node:http'
import app from './app.js'
import { env } from './config/env.js'
import { prisma } from './db/prisma.js'
import { initRealtime } from './lib/realtime.js'
import { startBackupScheduler } from './modules/platform/backups.js'
import { startNotificationSweeper, startPushFlusher } from './modules/notifications/service.js'

const server = createServer(app)
// Close idle or very slow connections so one client cannot hold server capacity.
server.requestTimeout = 30_000
server.headersTimeout = 20_000
server.keepAliveTimeout = 65_000
initRealtime(server)
startBackupScheduler()
startPushFlusher()
startNotificationSweeper()

server.listen(env.PORT, '0.0.0.0')

server.on('error', () => {
  process.exitCode = 1
})

let shuttingDown = false

async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true

  const forceExit = setTimeout(() => {
    process.exit(1)
  }, 10_000)
  forceExit.unref()

  server.close(async () => {
    await prisma.$disconnect()
    clearTimeout(forceExit)
    process.exit(0)
  })
}

process.once('SIGINT', () => shutdown())
process.once('SIGTERM', () => shutdown())
