// Typed error hierarchy — every thrown error maps to an HTTP status and a machine-readable code.
// The global errorHandler converts these into the canonical { success: false, error: {...} } envelope.

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string,
    public readonly details?: { field: string; message: string }[],
  ) {
    super(message)
    this.name = 'AppError'
    Error.captureStackTrace(this, this.constructor)
  }
}

// 404 — resource does not exist
export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND')
  }
}

// 400 — request body / params / query failed Zod validation
export class ValidationError extends AppError {
  constructor(message: string, details?: { field: string; message: string }[]) {
    super(message, 400, 'VALIDATION_ERROR', details)
  }
}

// 400 — uploaded file is not JPEG, PNG, or HEIC (detected via magic bytes)
export class UnsupportedFormatError extends AppError {
  constructor() {
    super('Only JPEG, PNG, and HEIC images are accepted', 400, 'UNSUPPORTED_FORMAT')
  }
}

// 409 — resource already exists or state conflict
export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT')
  }
}
