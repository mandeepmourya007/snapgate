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
const COMPRESSION_QUEUE = 'image-compression'
const VARIANTS_QUEUE = 'image-variants'

const connection = { url: env.REDIS_URL }

// Module-level queue instance — one Redis connection reused for all jobs
const variantsQueue = new Queue(VARIANTS_QUEUE, {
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
  const done = ['GENERATING_VARIANTS', 'COMPLETE']
  if (image.processingStatus && done.includes(image.processingStatus)) {
    console.log(`[compression] ${imageId} already past compression — skipping`)
    return
  }

  if (!image.s3KeyMaster) {
    throw new Error(`No master key found for image ${imageId} — conversion may have failed`)
  }

  await prisma.image.update({ where: { id: imageId }, data: { processingStatus: 'COMPRESSING' } })
  if (env.STAGE_DELAY_MS > 0) await new Promise((r) => setTimeout(r, env.STAGE_DELAY_MS))

  // Fetch the canonical master JPEG produced by the conversion worker
  const s3Obj = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET_NAME, Key: image.s3KeyMaster }))
  const masterBuffer = await streamToBuffer(s3Obj.Body as Readable)

  // Compress with mozjpeg encoder at q85 — significant file size reduction
  const compressedBuffer = await sharp(masterBuffer)
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer()

  const compressionRatio = masterBuffer.length / compressedBuffer.length

  const s3KeyCompressed = `compressed/${imageId}.jpg`
  await s3.send(new PutObjectCommand({
    Bucket: env.S3_BUCKET_NAME,
    Key: s3KeyCompressed,
    Body: compressedBuffer,
    ContentType: 'image/jpeg',
  }))

  await prisma.image.update({
    where: { id: imageId },
    data: { s3KeyCompressed, compressionRatio, processingStatus: 'GENERATING_VARIANTS' },
  })

  // Enqueue next stage — jobId makes it idempotent (duplicate enqueue = no-op)
  await variantsQueue.add('variants', { imageId }, { jobId: `variants-${imageId}` })

  console.log(`[compression] ${imageId} → compressed (${compressedBuffer.length} bytes, ratio=${compressionRatio.toFixed(2)}x)`)
}

async function main() {
  const worker = new Worker<{ imageId: string }>(
    COMPRESSION_QUEUE,
    async (job) => { await processJob(job.data.imageId) },
    { connection, concurrency: env.WORKER_CONCURRENCY },
  )

  worker.on('failed', async (job, err) => {
    console.error(`[compression] job ${job?.id} failed:`, err.message)
    const imageId = job?.data?.imageId
    if (imageId) {
      await prisma.image.update({
        where: { id: imageId },
        data: { processingStatus: 'FAILED', processingError: err.message },
      }).catch(() => { /* ignore */ })
    }
  })

  console.log(`[compression] worker running (concurrency=${env.WORKER_CONCURRENCY})`)

  async function shutdown() {
    await worker.close()
    await variantsQueue.close()
    await prisma.$disconnect()
    process.exit(0)
  }

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch((err) => {
  console.error('[compression] failed to start:', err)
  process.exit(1)
})
