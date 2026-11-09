import app from './app.js'
import { env } from './config/env.js'
import { prisma } from './db/prisma.js'

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`[api] listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`)
})

server.on('error', (error) => {
  console.error('[api] failed to start', error)
  process.exitCode = 1
})

let shuttingDown = false

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`[api] ${signal} received, shutting down`)

  const forceExit = setTimeout(() => {
    console.error('[api] shutdown timed out')
    process.exit(1)
  }, 10_000)
  forceExit.unref()

  server.close(async () => {
    await prisma.$disconnect()
    clearTimeout(forceExit)
    process.exit(0)
  })
}

process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
