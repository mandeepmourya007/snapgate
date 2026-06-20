// S3-compatible storage client (points at MinIO in dev, real AWS S3 in production).
// Swap S3_ENDPOINT in .env to switch between the two — no code changes needed.
import {
  S3Client,
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3'
import { env } from '../config/env'

export const s3 = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true, // required for MinIO — AWS S3 uses virtual-hosted style
})

// Creates the bucket on first run if it doesn't exist yet, and sets a CORS rule
// so browsers can fetch presigned URLs directly without going through the API.
export async function ensureBucket(): Promise<void> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET_NAME }))
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET_NAME }))
    await s3.send(
      new PutBucketCorsCommand({
        Bucket: env.S3_BUCKET_NAME,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: ['*'],
              AllowedMethods: ['GET'],
              AllowedHeaders: ['*'],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      }),
    )
  }
}

// Deletes multiple S3 objects in a single API call (used when deleting an image record).
// S3 returns HTTP 200 even when individual objects fail — we check the per-object
// Errors array and throw if any key could not be deleted.
// Note: missing keys are silently treated as success by S3/MinIO (idempotent).
export async function deleteS3Objects(keys: string[]): Promise<void> {
  if (keys.length === 0) return
  const result = await s3.send(
    new DeleteObjectsCommand({
      Bucket: env.S3_BUCKET_NAME,
      Delete: { Objects: keys.map((Key) => ({ Key })) },
    }),
  )
  if (result.Errors && result.Errors.length > 0) {
    const failed = result.Errors.map((e) => `${e.Key}: ${e.Message}`).join(', ')
    throw new Error(`S3 DeleteObjects partially failed: ${failed}`)
  }
}
