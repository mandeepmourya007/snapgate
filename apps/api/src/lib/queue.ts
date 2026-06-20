// BullMQ queues for the full image processing pipeline.
// Each queue is consumed by a stateless worker process — scale by running N copies.
import { Queue } from 'bullmq'
import { env } from '../config/env'

const connection = { url: env.REDIS_URL }

const defaultJobOptions = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 2000 },
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 50 },
}

// ── Validation ──────────────────────────────────────────────────────────────
export const VALIDATION_QUEUE = 'image-validation'
export interface ValidationJobData { imageId: string }
export const validationQueue = new Queue<ValidationJobData>(VALIDATION_QUEUE, { connection, defaultJobOptions })

// ── Conversion (EXIF strip + sRGB normalise + q92 master JPEG) ───────────────
export const CONVERSION_QUEUE = 'image-conversion'
export interface ConversionJobData { imageId: string }
export const conversionQueue = new Queue<ConversionJobData>(CONVERSION_QUEUE, { connection, defaultJobOptions })

// ── Compression (q85 + mozjpeg production JPEG) ──────────────────────────────
export const COMPRESSION_QUEUE = 'image-compression'
export interface CompressionJobData { imageId: string }
export const compressionQueue = new Queue<CompressionJobData>(COMPRESSION_QUEUE, { connection, defaultJobOptions })

// ── Variants (thumbnail / web / full) ───────────────────────────────────────
export const VARIANTS_QUEUE = 'image-variants'
export interface VariantsJobData { imageId: string }
export const variantsQueue = new Queue<VariantsJobData>(VARIANTS_QUEUE, { connection, defaultJobOptions })
