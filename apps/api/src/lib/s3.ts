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

// Deletes multiple S3 objects in a single API call (used when deleting an image record)
export async function deleteS3Objects(keys: string[]): Promise<void> {
  if (keys.length === 0) return
  await s3.send(
    new DeleteObjectsCommand({
      Bucket: env.S3_BUCKET_NAME,
      Delete: { Objects: keys.map((Key) => ({ Key })) },
    }),
  )
}
