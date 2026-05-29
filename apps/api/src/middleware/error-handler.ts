// Global error handler — must be mounted last in the Express middleware chain.
// Converts AppError / ZodError / Multer errors into the canonical response envelope:
// { success: false, error: { code, message, details? } }
import { Request, Response, NextFunction } from 'express'
import { ZodError } from 'zod'
import { AppError } from '../errors/app-error'

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  // Known application error — use its status code and message directly
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    })
  }

  // Zod validation error (e.g. thrown directly, not via validate middleware)
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
      },
    })
  }

  // Multer errors (file too large, wrong field name, etc.)
  if (err && typeof err === 'object' && 'code' in err) {
    const multerErr = err as { code: string; message: string }
    if (multerErr.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        error: { code: 'FILE_TOO_LARGE', message: 'File exceeds the 25 MB limit' },
      })
    }
    if (multerErr.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        error: { code: 'UNEXPECTED_FIELD', message: 'Upload field must be named "file"' },
      })
    }
  }

  // Unexpected error — log it but never leak internals to the client
  console.error('[unhandled error]', err)
  return res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  })
}
