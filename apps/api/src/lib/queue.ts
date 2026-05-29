// BullMQ queue for async image validation.
// Upload endpoints enqueue a job and return 202 immediately.
// The validation worker picks up jobs and processes them off the request thread.
import { Queue } from 'bullmq'
import { env } from '../config/env'

export const VALIDATION_QUEUE = 'image-validation'

export interface ValidationJobData {
  imageId: string
}

export const validationQueue = new Queue<ValidationJobData>(VALIDATION_QUEUE, {
  // URL string avoids ioredis version conflicts between top-level ioredis and BullMQ's bundled one
  connection: { url: env.REDIS_URL },
  defaultJobOptions: {
    attempts: 3,                              // retry up to 3 times on failure
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { count: 100 },         // keep last 100 completed jobs for debugging
    removeOnFail: { count: 50 },
  },
})
