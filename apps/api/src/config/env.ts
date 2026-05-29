// Validates all environment variables at startup using Zod.
// The app will exit immediately if any required variable is missing or invalid —
// so runtime errors from bad config never reach production.
import { config } from 'dotenv'
import { resolve } from 'path'
import { z } from 'zod'

config({ path: resolve(__dirname, '../../.env') })

const envSchema = z.object({
  NODE_ENV:                     z.enum(['development', 'production', 'test']).default('development'),
  PORT:                         z.coerce.number().int().min(1).default(4000),
  DATABASE_URL:                 z.string().url(),
  REDIS_URL:                    z.string().url(),
  S3_ENDPOINT:                  z.string().url(),
  S3_ACCESS_KEY_ID:             z.string().min(1),
  S3_SECRET_ACCESS_KEY:         z.string().min(1),
  S3_BUCKET_NAME:               z.string().min(1),
  S3_REGION:                    z.string().default('us-east-1'),
  CORS_ORIGIN:                  z.string().default('http://localhost:5173'),
  // Validation thresholds — all tunable without code changes
  MIN_FILE_SIZE_BYTES:          z.coerce.number().int().min(0).default(10240),
  MIN_IMAGE_WIDTH:              z.coerce.number().int().min(1).default(100),
  MIN_IMAGE_HEIGHT:             z.coerce.number().int().min(1).default(100),
  BLUR_THRESHOLD:               z.coerce.number().default(80),
  SIMILARITY_HAMMING_THRESHOLD: z.coerce.number().int().default(8),
  FACE_MIN_AREA_RATIO:          z.coerce.number().default(0.015),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment variables:')
  console.error(parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data
