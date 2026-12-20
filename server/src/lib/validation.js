import { z } from 'zod'
import { ApiError } from './apiError.js'

export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\D/g, ''))
  .transform((value) => {
    if (value.length === 12 && value.startsWith('91')) return value.slice(2)
    if (value.length === 11 && value.startsWith('0')) return value.slice(1)
    return value
  })
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.'))

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.')

export const idSchema = z.string().trim().min(1).max(64)

export const moneySchema = z.number().int().min(0).max(100_000_000)

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date (YYYY-MM-DD).')

export const googleMapsUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    try {
      const url = new URL(value)
      const host = url.hostname.toLowerCase()
      const googleHost =
        host === 'maps.app.goo.gl' || host === 'goo.gl' || /(^|\.)google\.[a-z.]+$/.test(host)
      const mapsPath =
        host === 'maps.app.goo.gl' || url.pathname.startsWith('/maps') || (host === 'goo.gl' && url.pathname.startsWith('/maps'))
      return url.protocol === 'https:' && googleHost && mapsPath
    } catch {
      return false
    }
  }, 'Paste a Google Maps share link, for example https://maps.app.goo.gl/...')

export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source])
    if (!result.success) {
      next(
        ApiError.unprocessable('VALIDATION_ERROR', 'Some details need attention.', {
          fields: result.error.flatten(),
        }),
      )
      return
    }
    if (source === 'query') {
      req.validatedQuery = result.data
    } else {
      req[source] = result.data
    }
    next()
  }
}
