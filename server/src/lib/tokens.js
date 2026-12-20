import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { ApiError } from './apiError.js'

const ISSUER = 'cake-atelier-api'
const AUDIENCE = 'cake-atelier-client'

export function signAccessToken(user) {
  return jwt.sign({ sub: user.id, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL,
    issuer: ISSUER,
    audience: AUDIENCE,
  })
}

export function verifyAccessToken(token) {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: ISSUER,
      audience: AUDIENCE,
    })
    if (payload.type !== 'access' || !payload.sub) throw new Error('Invalid token type')
    return payload
  } catch {
    throw ApiError.unauthorized('Your session has expired. Please sign in again.')
  }
}

export function createRefreshToken() {
  return crypto.randomBytes(48).toString('base64url')
}

export function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

const HOUR_MS = 60 * 60 * 1000

/** HttpOnly cookie policy shared by staff and customer refresh tokens. */
function refreshCookieOptions(extra = {}) {
  const sameSite = env.COOKIE_SAMESITE
  return {
    httpOnly: true,
    // SameSite=None is only honoured on Secure cookies, including in local
    // testing against an HTTPS tunnel.
    secure: env.NODE_ENV === 'production' || sameSite === 'none',
    sameSite,
    ...extra,
  }
}

/**
 * Remember-me keeps the long refresh window; a normal studio session is capped
 * to the working day so a shared front-desk browser does not stay signed in.
 */
export function refreshTokenTtlMs(rememberMe = false) {
  return rememberMe ? env.REFRESH_TOKEN_TTL_DAYS * 24 * HOUR_MS : env.SESSION_TTL_HOURS * HOUR_MS
}

export function refreshTokenExpiry(rememberMe = false) {
  return new Date(Date.now() + refreshTokenTtlMs(rememberMe))
}

export function setRefreshCookie(res, token, { rememberMe = false } = {}) {
  res.cookie('atelier_refresh', token, {
    ...refreshCookieOptions(),
    path: '/api/v1/auth',
    maxAge: refreshTokenTtlMs(rememberMe),
  })
}

export function clearRefreshCookie(res) {
  res.clearCookie('atelier_refresh', {
    ...refreshCookieOptions(),
    path: '/api/v1/auth',
  })
}

// Customers get their own refresh cookie per bakery so two storefront
// sessions can coexist in one browser without rotating each other out.
const LEGACY_CUSTOMER_COOKIE = 'atelier_customer_refresh'

function customerCookieName(shopSlug = '') {
  const suffix = String(shopSlug)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 64)
  return suffix ? `${LEGACY_CUSTOMER_COOKIE}_${suffix}` : LEGACY_CUSTOMER_COOKIE
}

export function setCustomerRefreshCookie(res, token, { shopSlug, rememberMe = true } = {}) {
  res.cookie(customerCookieName(shopSlug), token, {
    ...refreshCookieOptions(),
    path: '/api/v1/auth/customer',
    maxAge: refreshTokenTtlMs(rememberMe),
  })
}

export function clearCustomerRefreshCookie(res, shopSlug) {
  const options = {
    ...refreshCookieOptions(),
    path: '/api/v1/auth/customer',
  }
  res.clearCookie(customerCookieName(shopSlug), options)
  res.clearCookie(LEGACY_CUSTOMER_COOKIE, options)
}

export function customerRefreshCookie(req, shopSlug) {
  return (
    req.cookies?.[customerCookieName(shopSlug)] ?? req.cookies?.[LEGACY_CUSTOMER_COOKIE]
  )
}

export function refreshCookie(req) {
  return req.cookies?.atelier_refresh
}
