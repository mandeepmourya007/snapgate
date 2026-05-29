// Rules 5 & 6 — FACE: runs both face checks from a single detection pass to avoid
// running the model twice. Rejects if no face found, multiple faces, or face too small.
import { detectFaces } from '../helpers/face-detect'
import { env } from '../../config/env'
import type { RejectionReason } from '@snapgate/shared'

export interface FaceCheckResult {
  passed: boolean
  faceCount: number
  reasons: RejectionReason[]
}

export async function checkFace(buffer: Buffer): Promise<FaceCheckResult> {
  const { count, boxes, imageWidth, imageHeight } = await detectFaces(buffer)

  // Rule 6 — FACE_COUNT: exactly one face is required
  if (count === 0) {
    return {
      passed: false,
      faceCount: 0,
      reasons: [{
        rule: 'FACE_COUNT',
        message: 'No face detected in the image',
        detail: { faceCount: 0 },
      }],
    }
  }

  if (count > 1) {
    return {
      passed: false,
      faceCount: count,
      reasons: [{
        rule: 'FACE_COUNT',
        message: `Multiple faces detected (${count} faces found)`,
        detail: { faceCount: count },
      }],
    }
  }

  // Rule 5 — FACE_SIZE: face bounding box must cover a minimum percentage of the image
  const box = boxes[0]
  const faceAreaRatio = (box.width * box.height) / (imageWidth * imageHeight)

  if (faceAreaRatio < env.FACE_MIN_AREA_RATIO) {
    const pct = Math.round(faceAreaRatio * 100)
    const minPct = Math.round(env.FACE_MIN_AREA_RATIO * 100)
    return {
      passed: false,
      faceCount: count,
      reasons: [{
        rule: 'FACE_SIZE',
        message: `Face too small — fills ~${pct}% of image, minimum is ${minPct}%`,
        detail: { faceAreaRatio, threshold: env.FACE_MIN_AREA_RATIO },
      }],
    }
  }

  return { passed: true, faceCount: count, reasons: [] }
}
