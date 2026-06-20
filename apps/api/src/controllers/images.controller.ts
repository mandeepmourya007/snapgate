// Thin controllers — parse the request, call the service, send the response.
// All business logic lives in image.service.ts, not here.
import { Request, Response } from 'express'
import { asyncHandler } from '../middleware/async-handler'
import * as imageService from '../services/image.service'
import type { ListImagesQuery, ImageIdParam, PresignedUrlQuery } from '@snapgate/shared'

// POST /images — validates the file format, stores it in S3, queues validation
export const uploadImage = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: { code: 'NO_FILE', message: 'No file uploaded. Use the "file" field.' },
    })
  }
  const image = await imageService.uploadImage(req.file.buffer, req.file.originalname)
  // 202 Accepted — validation happens asynchronously, poll GET /:id for the result
  res.status(202).json({ success: true, data: { id: image.id, status: image.status } })
})

// GET /images — returns paginated list, optionally filtered by status
export const listImages = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as ListImagesQuery
  const result = await imageService.listImages(query)
  res.json({ success: true, data: result.data, pagination: result.pagination })
})

// GET /images/:id — returns a single image with full validation detail
export const getImage = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as ImageIdParam
  const image = await imageService.getImageById(id)
  res.json({ success: true, data: image })
})

// GET /images/:id/url — generates a presigned S3 URL (valid for 5 minutes)
export const getPresignedUrl = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as ImageIdParam
  const { variant } = req.query as unknown as PresignedUrlQuery
  const result = await imageService.getPresignedUrl(id, variant)
  res.json({ success: true, data: result })
})

// DELETE /images/:id — removes the DB record and all associated S3 objects
export const deleteImage = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as ImageIdParam
  await imageService.deleteImage(id)
  res.status(204).send()
})

// GET /images/:id/variants — returns all pipeline-generated variants with presigned URLs
export const getVariants = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as ImageIdParam
  const variants = await imageService.getImageVariants(id)
  res.json({ success: true, data: variants })
})
