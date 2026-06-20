import { z } from 'zod'
import { IMAGE_STATUS, VARIANT_TYPE } from '../constants/image-status'

export const imageIdParamSchema = z.object({
  id: z.string().uuid('Invalid image ID'),
})

export const listImagesQuerySchema = z.object({
  status: z.enum([IMAGE_STATUS.PENDING, IMAGE_STATUS.PROCESSING, IMAGE_STATUS.ACCEPTED, IMAGE_STATUS.REJECTED, IMAGE_STATUS.NEEDS_REVIEW]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export const presignedUrlQuerySchema = z.object({
  variant: z.enum(['original', 'converted']).default('original'),
})


export const variantTypeQuerySchema = z.object({
  type: z.enum([
    VARIANT_TYPE.THUMBNAIL,
    VARIANT_TYPE.WEB,
    VARIANT_TYPE.FULL,
  ] as const).optional(),
})

export type ImageIdParam = z.infer<typeof imageIdParamSchema>
export type ListImagesQuery = z.infer<typeof listImagesQuerySchema>
export type PresignedUrlQuery = z.infer<typeof presignedUrlQuerySchema>
export type VariantTypeQuery = z.infer<typeof variantTypeQuerySchema>
