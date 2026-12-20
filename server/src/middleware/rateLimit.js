import rateLimit from 'express-rate-limit'

function limitMessage(code, message) {
  return { error: { code, message } }
}

/** Broad per-IP cap for the whole API so no single client can flood it. */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => req.path === '/health' || req.path === '/',
  message: limitMessage(
    'TOO_MANY_REQUESTS',
    'Too many requests. Please slow down and try again in a minute.',
  ),
})

/** Image uploads write files or call Cloudinary, so they get a tighter cap. */
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: limitMessage(
    'TOO_MANY_UPLOADS',
    'Too many image uploads. Please wait a while and try again.',
  ),
})
