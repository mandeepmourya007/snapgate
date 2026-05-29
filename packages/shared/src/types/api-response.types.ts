// Canonical API response shapes used by both the Express API and the React frontend.
// Every endpoint returns one of these two shapes — never a raw object.

export interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
}

// Successful response — data is the payload, pagination is included on list endpoints
export interface ApiSuccess<T> {
  success: true
  data: T
  pagination?: PaginationMeta
}

// Error response — code is machine-readable, message is human-readable
export interface ApiError {
  success: false
  error: {
    code: string
    message: string
    details?: { field: string; message: string }[] // only present on validation errors
  }
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError
