import '../config/env'
import { Worker } from 'bullmq'
import { Prisma } from '@snapgate/db'
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { Readable } from 'stream'
import { env } from '../config/env'
import { prisma } from '../lib/prisma'
import { s3 } from '../lib/s3'
import { VALIDATION_QUEUE, type ValidationJobData, conversionQueue } from '../lib/queue'
import { validateImage } from '../validation'
import { isHeic, convertHeicToJpeg } from '../validation/helpers/heic'
import { ensureFaceModel } from '../validation/helpers/face-detect'

// Use URL string directly to avoid ioredis version conflicts with BullMQ's bundled ioredis
const connection = { url: env.REDIS_URL }

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks)
}

async function processJob(imageId: string) {
  console.log(`[worker] processing ${imageId}`)

  await prisma.image.update({ where: { id: imageId }, data: { status: 'PROCESSING' } })

  // Fetch original from MinIO
  const image = await prisma.image.findUniqueOrThrow({ where: { id: imageId } })
  const s3Obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: image.s3KeyOriginal }))
  let buffer = await streamToBuffer(s3Obj.Body as Readable)

  // HEIC → JPEG conversion
  let s3KeyConverted: string | null = null
  let convertedMime: string | null = null

  if (isHeic(image.mimeType)) {
    console.log(`[worker] converting HEIC → JPEG for ${imageId}`)
    buffer = await convertHeicToJpeg(buffer)
    s3KeyConverted = `converted/${imageId}.jpg`
    convertedMime = 'image/jpeg'

    await s3.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET_NAME,
      Key: s3KeyConverted,
      Body: buffer,
      ContentType: 'image/jpeg',
    }))

    await prisma.image.update({
      where: { id: imageId },
      data: { s3KeyConverted, convertedMime },
    })
  }

  // Run all 6 validation rules
  const result = await validateImage(buffer, imageId)

  // Determine final status
  let status: 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW'
  if (result.needsReview) {
    status = 'NEEDS_REVIEW'
  } else if (result.accepted) {
    status = 'ACCEPTED'
  } else {
    status = 'REJECTED'
  }

  await prisma.image.update({
    where: { id: imageId },
    data: {
      status,
      width: result.width,
      height: result.height,
      dhash: result.dhash,
      faceCount: result.faceCount,
      blurScore: result.blurScore,
      // Prisma Json field requires Prisma.InputJsonValue — serialise through JSON to satisfy the type
      rejectionReasons: result.rejectionReasons.length > 0
        ? (result.rejectionReasons as unknown as Prisma.InputJsonValue)
        : Prisma.DbNull,
      ...(status === 'ACCEPTED' ? { processingStatus: 'QUEUED' } : {}),
    },
  })

  // Enqueue AFTER the DB write (processingStatus=QUEUED is visible first).
  // jobId deduplicates retries — safe to call multiple times.
  if (status === 'ACCEPTED') {
    await conversionQueue.add('convert', { imageId }, { jobId: `convert-${imageId}` })
    console.log(`[worker] ${imageId} → ${status} — queued for processing pipeline`)
  } else {
    console.log(`[worker] ${imageId} → ${status}${result.rejectionReasons.length > 0 ? ` (${result.rejectionReasons.map(r => r.rule).join(', ')})` : ''}`)
  }
}

async function main() {
  console.log('[worker] pre-loading face detection model...')
  await ensureFaceModel()
  console.log('[worker] face model ready')

  const worker = new Worker<ValidationJobData>(
    VALIDATION_QUEUE,
    async (job) => {
      await processJob(job.data.imageId)
    },
    {
      connection,
      concurrency: 2,
    },
  )

  worker.on('failed', async (job, err) => {
    console.error(`[worker] job ${job?.id} failed:`, err.message)
    const imageId = job?.data?.imageId
    if (imageId) {
      await prisma.image.update({
        where: { id: imageId },
        data: { status: 'NEEDS_REVIEW' },
      }).catch(() => { /* ignore — image may have been deleted */ })
    }
  })

  console.log('[worker] snapgate validation worker running')

  async function shutdown() {
    await worker.close()
    await prisma.$disconnect()
    process.exit(0)
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((err) => {
  console.error('[worker] failed to start:', err)
  process.exit(1)
})
