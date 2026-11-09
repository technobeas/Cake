import { Prisma } from '@prisma/client'
import { ZodError } from 'zod'
import { ApiError } from '../lib/apiError.js'

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'This API route does not exist.',
    },
  })
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error)
    return
  }

  if (error instanceof ApiError) {
    res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    })
    return
  }

  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Some details need attention.',
        details: { fields: error.flatten() },
      },
    })
    return
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      res.status(409).json({
        error: {
          code: 'UNIQUE_CONFLICT',
          message: 'A record with that value already exists.',
          details: { target: error.meta?.target },
        },
      })
      return
    }
    if (error.code === 'P2025') {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'The requested record was not found.' },
      })
      return
    }
    if (error.code === 'P2034') {
      res.status(409).json({
        error: {
          code: 'CONCURRENT_UPDATE',
          message: 'That slot was taken while you were checking out. Please try again.',
        },
      })
      return
    }
  }

  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' },
    })
    return
  }

  console.error('[api] unhandled error', error)
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
  })
}
