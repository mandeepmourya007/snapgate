// Rule 4 — BLUR: rejects images that are too blurry.
// Uses variance of Laplacian — higher score = sharper image.
import { computeBlurScore } from '../helpers/laplacian'
import { env } from '../../config/env'
import type { RejectionReason } from '@snapgate/shared'

export async function checkBlur(
  buffer: Buffer,
): Promise<{ passed: boolean; score: number; reason?: RejectionReason }> {
  const score = await computeBlurScore(buffer)

  if (score < env.BLUR_THRESHOLD) {
    return {
      passed: false,
      score,
      reason: {
        rule: 'BLUR',
        message: `Image is too blurry — sharpness score ${Math.round(score)}, minimum is ${env.BLUR_THRESHOLD}`,
        detail: { blurScore: score, threshold: env.BLUR_THRESHOLD },
      },
    }
  }

  return { passed: true, score }
}
