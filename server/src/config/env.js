import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Port 0 asks the OS for a free ephemeral port, which keeps local test runs
  // from colliding with a development server.
  PORT: z.coerce.number().int().min(0).max(65_535).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  // Cross-site deployments (static site on a different registrable domain)
  // need SameSite=None; same-site or local development should keep lax.
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  // Platform backups: local archive directory, automatic backup interval
  // (0 disables the scheduler) and how many completed archives to keep.
  BACKUP_DIR: z.string().optional(),
  BACKUP_SCHEDULE_HOURS: z.coerce.number().int().min(0).default(24),
  BACKUP_RETENTION: z.coerce.number().int().min(1).max(365).default(14),
  // Staff sessions: a normal sign-in expires after this many hours, while
  // "remember me" keeps the long REFRESH_TOKEN_TTL_DAYS window.
  SESSION_TTL_HOURS: z.coerce.number().int().positive().max(720).default(12),
  // Web push is optional: without a VAPID key pair the API keeps in-app
  // notifications working and reports push as not configured.
  PUSH_VAPID_PUBLIC_KEY: z.string().optional(),
  PUSH_VAPID_PRIVATE_KEY: z.string().optional(),
  PUSH_VAPID_SUBJECT: z.string().default('mailto:hello@thecakeatelier.com'),
  // Firebase Google sign-in. Project ID is enough to verify ID tokens; a
  // service account JSON is optional when a deployment needs explicit credentials.
  FIREBASE_PROJECT_ID: z.string().trim().optional(),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')
  throw new Error(`Invalid environment configuration: ${fields}`)
}

export const env = parsed.data
