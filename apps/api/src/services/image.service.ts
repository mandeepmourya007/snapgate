// Core image business logic — handles upload, listing, retrieval, presigned URLs, and deletion.
// All Prisma queries live here; controllers stay thin and just delegate to these functions.
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { v4 as uuidv4 } from 'uuid'
import { prisma } from '../lib/prisma'
import { s3, deleteS3Objects } from '../lib/s3'
import { validationQueue } from '../lib/queue'
import { env } from '../config/env'
import { NotFoundError, UnsupportedFormatError } from '../errors/app-error'
import type { ListImagesQuery } from '@snapgate/shared'

// file-type v22 is ESM-only — must use dynamic import in a CJS module
const getFileType = async (buf: Buffer) => {
  const { fileTypeFromBuffer } = await import('file-type')
  return fileTypeFromBuffer(buf)
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/heic', 'image/heif'])
const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heic',
}

// Validates format via magic bytes (not client headers), streams file to S3,
// creates a PENDING DB record, and enqueues an async validation job.
// Returns immediately with the new image id — caller polls for the final status.
export async function uploadImage(buffer: Buffer, originalName: string) {
  const detected = await getFileType(buffer)
  const mime = detected?.mime ?? ''

  if (!ALLOWED_MIME_TYPES.has(mime)) {
    throw new UnsupportedFormatError()
  }

  const id = uuidv4()
  const ext = MIME_TO_EXT[mime] ?? 'bin'
  // Use UUID as the S3 key — never the client-supplied filename — to prevent path traversal
  const s3Key = `originals/${id}.${ext}`

  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET_NAME,
      Key: s3Key,
      Body: buffer,
      ContentType: mime,
    }),
  )

  const image = await prisma.image.create({
    data: {
      id,
      originalName,
      mimeType: mime,
      sizeBytes: buffer.length,
      s3KeyOriginal: s3Key,
      status: 'PENDING',
    },
  })

  // jobId = imageId makes the job idempotent — safe to retry on worker failure
  await validationQueue.add('validate', { imageId: id }, { jobId: id })

  return image
}

// Returns a paginated list of images, optionally filtered by status.
// Used by the frontend to populate both the Accepted and Rejected sections.
export async function listImages(query: ListImagesQuery) {
  const { status, page, limit } = query
  const where = status ? { status } : {}
  const skip = (page - 1) * limit

  const [data, total] = await Promise.all([
    prisma.image.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.image.count({ where }),
  ])

  return {
    data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  }
}

// Fetches a single image by id — throws 404 if not found
export async function getImageById(id: string) {
  const image = await prisma.image.findUnique({ where: { id } })
  if (!image) throw new NotFoundError('Image not found')
  return image
}

// Generates a short-lived presigned S3 GET URL (5 minutes) so the browser can
// display the image without exposing S3 credentials or making the bucket public.
export async function getPresignedUrl(id: string, variant: 'original' | 'converted') {
  const image = await getImageById(id)

  const key = variant === 'converted' ? image.s3KeyConverted : image.s3KeyOriginal
  if (!key) {
    throw new NotFoundError(
      variant === 'converted'
        ? 'Converted file not available — image may not be HEIC or not yet processed'
        : 'Original file not found',
    )
  }

  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: key }),
    { expiresIn: 300 },
  )

  return { url, expiresIn: 300 }
}

// Deletes the DB record and ALL associated S3 objects:
// original, HEIC-converted, master JPEG, compressed JPEG, and all variants.
// Prisma onDelete: Cascade handles ImageVariant rows automatically.
export async function deleteImage(id: string) {
  const image = await getImageById(id)

  // Collect variant S3 keys before deleting (Prisma cascade removes rows, not S3 objects)
  const variants = await prisma.imageVariant.findMany({ where: { imageId: id }, select: { s3Key: true } })
  const variantKeys = variants.map((v) => v.s3Key)

  const keysToDelete = [
    image.s3KeyOriginal,
    image.s3KeyConverted,
    image.s3KeyMaster,
    image.s3KeyCompressed,
    ...variantKeys,
  ].filter(Boolean) as string[]

  await deleteS3Objects(keysToDelete)
  await prisma.image.delete({ where: { id } })
}

// Returns all generated variants for an image, each with a short-lived presigned URL.
export async function getImageVariants(id: string) {
  await getImageById(id) // throws 404 if image not found

  const variants = await prisma.imageVariant.findMany({
    where: { imageId: id },
    orderBy: { variantType: 'asc' },
  })

  const withUrls = await Promise.all(
    variants.map(async (v) => {
      const url = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: v.s3Key }),
        { expiresIn: 300 },
      )
      return { ...v, url, createdAt: v.createdAt.toISOString() }
    }),
  )

  return withUrls
}
