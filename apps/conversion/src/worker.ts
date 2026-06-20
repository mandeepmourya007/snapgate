import { config } from 'dotenv'
import { resolve } from 'path'
config({ path: resolve(__dirname, '../.env') })

import os from 'os'
import { Worker, Queue } from 'bullmq'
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

// ── Queue names (must match apps/api/src/lib/queue.ts) ───────────────────────
const CONVERSION_QUEUE = 'image-conversion'
const COMPRESSION_QUEUE = 'image-compression'

const connection = { url: env.REDIS_URL }

// Module-level queue instance — one Redis connection reused for all jobs
const compressionQueue = new Queue(COMPRESSION_QUEUE, {
  connection,
  defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: { count: 100 }, removeOnFail: { count: 50 } },
})

// ── Helpers ───────────────────────────────────────────────────────────────────
async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  return Buffer.concat(chunks)
}

// ── Worker ───────────────────────────────────────────────────────────────────
async function processJob(imageId: string) {
  const image = await prisma.image.findUniqueOrThrow({ where: { id: imageId } })

  // Idempotency: skip if already past this stage
  const done = ['COMPRESSING', 'GENERATING_VARIANTS', 'COMPLETE']
  if (image.processingStatus && done.includes(image.processingStatus)) {
    console.log(`[conversion] ${imageId} already past conversion — skipping`)
    return
  }

  await prisma.image.update({ where: { id: imageId }, data: { processingStatus: 'CONVERTING' } })
  if (env.STAGE_DELAY_MS > 0) await new Promise((r) => setTimeout(r, env.STAGE_DELAY_MS))

  // Prefer the HEIC-converted JPEG if it exists; else use the original
  const sourceKey = image.s3KeyConverted ?? image.s3KeyOriginal
  const s3Obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: sourceKey }))
  const sourceBuffer = await streamToBuffer(s3Obj.Body as Readable)

  // Normalise: strip EXIF (sharp default), convert to sRGB, re-encode at q92 (canonical master)
  const masterBuffer = await sharp(sourceBuffer)
    .toColorspace('srgb')
    .jpeg({ quality: 92 })
    .toBuffer()

  const s3KeyMaster = `masters/${imageId}.jpg`
  await s3.send(new PutObjectCommand({
    Bucket: env.S3_BUCKET_NAME,
    Key: s3KeyMaster,
    Body: masterBuffer,
    ContentType: 'image/jpeg',
  }))

  await prisma.image.update({
    where: { id: imageId },
    data: { s3KeyMaster, processingStatus: 'COMPRESSING' },
  })

  // Enqueue next stage — jobId makes it idempotent (duplicate enqueue = no-op)
  await compressionQueue.add('compress', { imageId }, { jobId: `compress-${imageId}` })

  console.log(`[conversion] ${imageId} → master JPEG saved (${masterBuffer.length} bytes)`)
}

async function main() {
  const worker = new Worker<{ imageId: string }>(
    CONVERSION_QUEUE,
    async (job) => { await processJob(job.data.imageId) },
    { connection, concurrency: env.WORKER_CONCURRENCY },
  )

  worker.on('failed', async (job, err) => {
    console.error(`[conversion] job ${job?.id} failed:`, err.message)
    const imageId = job?.data?.imageId
    if (imageId) {
      await prisma.image.update({
        where: { id: imageId },
        data: { processingStatus: 'FAILED', processingError: err.message },
      }).catch(() => { /* ignore — image may not exist */ })
    }
  })

  console.log(`[conversion] worker running (concurrency=${env.WORKER_CONCURRENCY})`)

  async function shutdown() {
    await worker.close()
    await compressionQueue.close()
    await prisma.$disconnect()
    process.exit(0)
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((err) => {
  console.error('[conversion] failed to start:', err)
  process.exit(1)
})
