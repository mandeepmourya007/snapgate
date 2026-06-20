export const IMAGE_STATUS = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
} as const

export type ImageStatusValue = (typeof IMAGE_STATUS)[keyof typeof IMAGE_STATUS]

export const PROCESSING_STATUS = {
  QUEUED: 'QUEUED',
  CONVERTING: 'CONVERTING',
  COMPRESSING: 'COMPRESSING',
  GENERATING_VARIANTS: 'GENERATING_VARIANTS',
  COMPLETE: 'COMPLETE',
  FAILED: 'FAILED',
} as const

export type ProcessingStatusValue = (typeof PROCESSING_STATUS)[keyof typeof PROCESSING_STATUS]

export const VARIANT_TYPE = {
  THUMBNAIL: 'THUMBNAIL',
  WEB: 'WEB',
  FULL: 'FULL',
} as const

export type VariantTypeValue = (typeof VARIANT_TYPE)[keyof typeof VARIANT_TYPE]
