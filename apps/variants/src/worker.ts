import { config } from 'dotenv'
import { resolve } from 'path'
config({ path: resolve(__dirname, '../.env') })

import os from 'os'
import { Worker } from 'bullmq'
import { z } from 'zod'
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { S3Client } from '@aws-sdk/client-s3'
import { Readable } from 'stream'
import sharp from 'sharp'
import { prisma } from '@snapgate/db'

// ── Env validation ────────────────────────────────────────────────────────────
const env = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  S3_ENDPOINT: z.string().url(),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_BUCKET_NAME: z.string().min(1),
  S3_REGION: z.string().default('us-east-1'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).default(Math.max(1, os.cpus().length - 1)),
  STAGE_DELAY_MS: z.coerce.number().int().min(0).default(1500),
}).parse(process.env)

// ── S3 client ────────────────────────────────────────────────────────────────
const s3 = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  forcePathStyle: true,
})

// ── Queue name (must match apps/api/src/lib/queue.ts) ────────────────────────
const VARIANTS_QUEUE = 'image-variants'

const connection = { url: env.REDIS_URL }

// ── Helpers ───────────────────────────────────────────────────────────────────
async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks)
}

// Variant specs agreed in architecture review
const VARIANT_SPECS = [
  { type: 'THUMBNAIL' as const, resize: { width: 150, height: 150, fit: 'cover' as const } },
  { type: 'WEB' as const,       resize: { width: 800, fit: 'inside' as const, withoutEnlargement: true } },
  { type: 'FULL' as const,      resize: null },
] as const

// ── Worker ───────────────────────────────────────────────────────────────────
async function processJob(imageId: string) {
  const image = await prisma.image.findUniqueOrThrow({ where: { id: imageId } })

  // Idempotency: skip if already complete
  if (image.processingStatus === 'COMPLETE') {
    console.log(`[variants] ${imageId} already COMPLETE — skipping`)
    return
  }

  if (!image.s3KeyCompressed) {
    throw new Error(`No compressed key found for image ${imageId} — compression may have failed`)
  }

  if (env.STAGE_DELAY_MS > 0) await new Promise((r) => setTimeout(r, env.STAGE_DELAY_MS))

  // Fetch the q85 compressed JPEG produced by the compression worker
  const s3Obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: image.s3KeyCompressed }))
  const compressedBuffer = await streamToBuffer(s3Obj.Body as Readable)
  const compressedSize = compressedBuffer.length

  // Generate each variant, upload to S3, prepare DB upsert data
  for (const spec of VARIANT_SPECS) {
    let pipeline = sharp(compressedBuffer)

    if (spec.resize !== null) {
      pipeline = pipeline.resize(spec.resize)
    }

    const variantBuffer = await pipeline.jpeg({ quality: 85 }).toBuffer()
    const metadata = await sharp(variantBuffer).metadata()

    const s3Key = `variants/${imageId}/${spec.type.toLowerCase()}.jpg`

    await s3.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET_NAME,
      Key: s3Key,
      Body: variantBuffer,
      ContentType: 'image/jpeg',
    }))

    // Upsert — re-running the same job is safe due to @@unique([imageId, variantType])
    await prisma.imageVariant.upsert({
      where: { imageId_variantType: { imageId, variantType: spec.type } },
      create: {
        imageId,
        variantType: spec.type,
        s3Key,
        format: 'image/jpeg',
        width: metadata.width ?? 0,
        height: metadata.height ?? 0,
        sizeBytes: variantBuffer.length,
        compressionRatio: compressedSize / variantBuffer.length,
      },
      update: {
        s3Key,
        width: metadata.width ?? 0,
        height: metadata.height ?? 0,
        sizeBytes: variantBuffer.length,
        compressionRatio: compressedSize / variantBuffer.length,
      },
    })

    console.log(`[variants] ${imageId} → ${spec.type} (${variantBuffer.length} bytes)`)
  }

  await prisma.image.update({ where: { id: imageId }, data: { processingStatus: 'COMPLETE' } })
  console.log(`[variants] ${imageId} → COMPLETE`)
}

async function main() {
  const worker = new Worker<{ imageId: string }>(
    VARIANTS_QUEUE,
    async (job) => { await processJob(job.data.imageId) },
    { connection, concurrency: env.WORKER_CONCURRENCY },
  )

  worker.on('failed', async (job, err) => {
    console.error(`[variants] job ${job?.id} failed:`, err.message)
    const imageId = job?.data?.imageId
    if (imageId) {
      await prisma.image.update({
        where: { id: imageId },
        data: { processingStatus: 'FAILED', processingError: err.message },
      }).catch(() => { /* ignore */ })
    }
  })

  console.log(`[variants] worker running (concurrency=${env.WORKER_CONCURRENCY})`)

  async function shutdown() {
    await worker.close()
    await prisma.$disconnect()
    process.exit(0)
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((err) => {
  console.error('[variants] failed to start:', err)
  process.exit(1)
})
