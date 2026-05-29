// Rule 1 — SIZE: rejects images that are too small in file size or pixel dimensions.
// Thresholds are set via environment variables so they can be tuned without code changes.
import sharp from 'sharp'
import { env } from '../../config/env'
import type { RejectionReason } from '@snapgate/shared'

export async function checkSize(
  buffer: Buffer,
): Promise<{ passed: boolean; reason?: RejectionReason; width?: number; height?: number }> {
  const meta = await sharp(buffer).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0

  if (buffer.length < env.MIN_FILE_SIZE_BYTES) {
    return {
      passed: false,
      width,
      height,
      reason: {
        rule: 'SIZE',
        message: `File too small — ${Math.round(buffer.length / 1024)} KB uploaded, minimum is ${Math.round(env.MIN_FILE_SIZE_BYTES / 1024)} KB`,
        detail: { sizeBytes: buffer.length, minBytes: env.MIN_FILE_SIZE_BYTES },
      },
    }
  }

  if (width < env.MIN_IMAGE_WIDTH || height < env.MIN_IMAGE_HEIGHT) {
    return {
      passed: false,
      width,
      height,
      reason: {
        rule: 'SIZE',
        message: `Image too small — ${width}×${height}px uploaded, minimum is ${env.MIN_IMAGE_WIDTH}×${env.MIN_IMAGE_HEIGHT}px`,
        detail: { width, height, minWidth: env.MIN_IMAGE_WIDTH, minHeight: env.MIN_IMAGE_HEIGHT },
      },
    }
  }

  return { passed: true, width, height }
}
