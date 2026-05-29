// Validates a specific part of the request (body / query / params) against a Zod schema.
// On success it replaces req[prop] with the parsed, coerced, and defaulted value.
// On failure it passes a ValidationError to the next error handler.
import { Request, Response, NextFunction } from 'express'
import { ZodSchema, ZodError } from 'zod'
import { ValidationError } from '../errors/app-error'

type RequestProp = 'body' | 'query' | 'params'

export const validate =
  (schema: ZodSchema, prop: RequestProp = 'body') =>
  (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[prop])
    if (!result.success) {
      const details = (result.error as ZodError).errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }))
      return next(new ValidationError('Validation failed', details))
    }
    // Overwrite with parsed values (coercion + defaults applied)
    ;(req as unknown as Record<string, unknown>)[prop] = result.data
    next()
  }
