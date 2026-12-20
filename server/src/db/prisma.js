import { AsyncLocalStorage } from 'node:async_hooks'
import { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'

const globalForPrisma = globalThis
const PRISMA_DRIVER_ADAPTER = process.env.PRISMA_DRIVER_ADAPTER
const log = env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']

/**
 * Local Node deployments use Prisma's normal engine. Cloudflare Workers cannot
 * load a native engine, so the worker build generates an engine-less client and
 * sets PRISMA_DRIVER_ADAPTER=neon to connect through Neon's serverless driver.
 */
let NeonAdapter
if (PRISMA_DRIVER_ADAPTER === 'neon') {
  const { PrismaNeon } = await import('@prisma/adapter-neon')
  NeonAdapter = PrismaNeon
}

function createPrismaClient() {
  const adapter = NeonAdapter ? new NeonAdapter({ connectionString: env.DATABASE_URL }) : undefined
  return new PrismaClient({
    ...(adapter ? { adapter } : {}),
    log,
  })
}

const requestPrisma = new AsyncLocalStorage()
const basePrisma = createPrismaClient()

const prismaForNode = (globalForPrisma.__cakeAtelierPrisma ??= basePrisma)

// Workers bind network I/O (including Neon's WebSocket pool) to the request
// that created it. The proxy sends each request to its own client instead of
// reusing a pool from an earlier request.
export const prisma =
  PRISMA_DRIVER_ADAPTER === 'neon'
    ? new Proxy(
        {},
        {
          get(_target, property) {
            const client = requestPrisma.getStore() ?? basePrisma
            const value = Reflect.get(client, property, client)
            return typeof value === 'function' ? value.bind(client) : value
          },
        },
      )
    : prismaForNode

/**
 * Give one Worker request its own Prisma client and close the Neon connection
 * when the response ends. Without this, a second request fails with
 * "Cannot perform I/O on behalf of a different request".
 */
export function requestPrismaScope(req, res, next) {
  if (PRISMA_DRIVER_ADAPTER !== 'neon') return next()
  const client = createPrismaClient()
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    client.$disconnect().catch(() => {})
  }
  res.once('finish', close)
  res.once('close', close)
  requestPrisma.run(client, next)
}
