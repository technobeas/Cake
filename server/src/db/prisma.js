import { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'

const globalForPrisma = globalThis
const PRISMA_DRIVER_ADAPTER = process.env.PRISMA_DRIVER_ADAPTER
const log = env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']

/**
 * Local Node deployments use Prisma's normal engine. Cloudflare Workers cannot
 * load a native engine, so the worker build generates an engine-less client and
 * sets PRISMA_DRIVER_ADAPTER=neon.
 *
 * In Workers, a shared Neon WebSocket pool fails on the next request because
 * Workers bind network I/O to the request that opened it. Creating a new Prisma
 * client for every request also exceeds the Workers CPU limit.
 *
 * The hybrid adapter keeps one shared Prisma client:
 * - normal queries use Neon's stateless HTTP driver (no held connection), and
 * - every interactive transaction opens its own WebSocket pool and closes it
 *   as soon as the transaction commits or rolls back.
 */
let createAdapterFactory
if (PRISMA_DRIVER_ADAPTER === 'neon') {
  const { PrismaNeon, PrismaNeonHTTP } = await import('@prisma/adapter-neon')

  class HybridNeonAdapterFactory {
    provider = 'postgres'
    adapterName = 'neon-hybrid'

    constructor(config) {
      this.connectionString = config.connectionString
      this.httpFactory = new PrismaNeonHTTP(config.connectionString)
    }

    async connect() {
      const http = await this.httpFactory.connect()
      const connectionString = this.connectionString

      return {
        provider: 'postgres',
        adapterName: 'neon-hybrid',
        getConnectionInfo: () => ({ supportsRelationJoins: true }),
        queryRaw: (query) => http.queryRaw(query),
        executeRaw: (query) => http.executeRaw(query),
        executeScript: (script) => http.executeScript(script),
        dispose: () => http.dispose(),
        startTransaction: async (isolationLevel) => {
          const wsFactory = new PrismaNeon({ connectionString })
          const ws = await wsFactory.connect()
          let transaction
          try {
            transaction = await ws.startTransaction(isolationLevel)
          } catch (error) {
            await ws.dispose().catch(() => {})
            throw error
          }
          const finish = async (action) => {
            try {
              await action()
            } finally {
              await ws.dispose().catch(() => {})
            }
          }
          return {
            provider: 'postgres',
            adapterName: 'neon-hybrid-tx',
            options: { usePhantomQuery: false },
            queryRaw: (query) => transaction.queryRaw(query),
            executeRaw: (query) => transaction.executeRaw(query),
            executeScript: (script) => transaction.executeScript(script),
            commit: () => finish(() => transaction.commit()),
            rollback: () => finish(() => transaction.rollback()),
          }
        },
      }
    }
  }

  createAdapterFactory = (connectionString) => new HybridNeonAdapterFactory({ connectionString })
}

function createPrismaClient() {
  const adapter = createAdapterFactory ? createAdapterFactory(env.DATABASE_URL) : undefined
  return new PrismaClient({
    ...(adapter ? { adapter } : {}),
    log,
  })
}

export const prisma = (globalForPrisma.__cakeAtelierPrisma ??= createPrismaClient())
