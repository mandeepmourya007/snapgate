// Wraps an async route handler so any thrown error is forwarded to Express's
// error-handling middleware instead of causing an unhandled promise rejection.
import { Request, Response, NextFunction } from 'express'

type AsyncFn = (req: Request, res: Response, next: NextFunction) => Promise<unknown>

export const asyncHandler =
  (fn: AsyncFn) => (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next)
  }
