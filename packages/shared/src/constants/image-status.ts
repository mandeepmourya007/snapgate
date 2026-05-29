export const IMAGE_STATUS = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
} as const

export type ImageStatusValue = (typeof IMAGE_STATUS)[keyof typeof IMAGE_STATUS]
