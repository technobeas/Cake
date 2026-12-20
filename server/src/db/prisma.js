import { PrismaClient } from '@prisma/client'
import { env } from '../config/env.js'

const globalForPrisma = globalThis

/**
 * Local Node deployments use Prisma's normal engine. Cloudflare Workers cannot
 * load a native engine, so the worker build generates an engine-less client and
 * sets PRISMA_DRIVER_ADAPTER=neon to connect through Neon's serverless driver.
 */
let adapter
if (process.env.PRISMA_DRIVER_ADAPTER === 'neon') {
  const { PrismaNeon } = await import('@prisma/adapter-neon')
  adapter = new PrismaNeon({ connectionString: env.DATABASE_URL })
}

export const prisma =
  globalForPrisma.__cakeAtelierPrisma ??
  new PrismaClient({
    ...(adapter ? { adapter } : {}),
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })

if (env.NODE_ENV !== 'production') {
  globalForPrisma.__cakeAtelierPrisma = prisma
}
