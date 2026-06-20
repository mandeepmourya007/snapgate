// Defines all /api/v1/images routes.
// Middleware runs in order: validate params/query → controller handler.
import { Router } from 'express'
import { upload } from '../middleware/upload'
import { validate } from '../middleware/validate'
import {
  imageIdParamSchema,
  listImagesQuerySchema,
  presignedUrlQuerySchema,
} from '@snapgate/shared'
import * as ctrl from '../controllers/images.controller'

const router = Router()

// POST   /images           — upload a new image (multipart/form-data, field name: "file")
router.post('/', upload.single('file'), ctrl.uploadImage)

// GET    /images           — list images with optional status filter and pagination
router.get('/', validate(listImagesQuerySchema, 'query'), ctrl.listImages)

// GET    /images/:id/url      — get a short-lived presigned S3 URL to view the image
// Note: must be registered before /:id so Express doesn't treat "url" as an id
router.get('/:id/url',
  validate(imageIdParamSchema, 'params'),
  validate(presignedUrlQuerySchema, 'query'),
  ctrl.getPresignedUrl,
)

// GET    /images/:id/variants — get all pipeline-generated size variants with presigned URLs
// Note: must also be registered before /:id
router.get('/:id/variants', validate(imageIdParamSchema, 'params'), ctrl.getVariants)

// GET    /images/:id          — get full image record including validation status and reasons
router.get('/:id', validate(imageIdParamSchema, 'params'), ctrl.getImage)

// DELETE /images/:id       — delete the DB record and both S3 objects (original + converted)
router.delete('/:id', validate(imageIdParamSchema, 'params'), ctrl.deleteImage)

export default router
