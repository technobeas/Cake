import { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'

const globalForPrisma = globalThis
const PRISMA_DRIVER_ADAPTER = process.env.PRISMA_DRIVER_ADAPTER
const log = env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']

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

// Cloudflare Workers can cancel a request before Prisma's process.nextTick
// dispatch runs. The shared dataloader then keeps tickActive=true and waits
// forever for a tick that will never fire. Make sure any batch that is still
// pending gets dispatched when another query is made.
const prismaRequestHandler = prisma._requestHandler
if (prismaRequestHandler?.dataloader?.request) {
  const dataloader = prismaRequestHandler.dataloader
  const originalDataloaderRequest = dataloader.request.bind(dataloader)
  dataloader.request = function (request) {
    // A canceled request can leave batches waiting for a process.nextTick that
    // never fires. Dispatch any pending batches from a later request instead.
    Promise.resolve().then(() => {
      if (this.batches && Object.keys(this.batches).length > 0) {
        this.dispatchBatches()
      }
    })
    this.tickActive = false
    return originalDataloaderRequest(request)
  }
}
