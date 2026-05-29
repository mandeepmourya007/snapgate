// Validation orchestrator — runs all 6 rules in order from cheapest to most expensive.
// Each rule is isolated in its own try/catch so one failing analyser never stops the rest.
// If an analyser throws unexpectedly, the image is marked NEEDS_REVIEW instead of crashing.
import type { RejectionReason } from '@snapgate/shared'
import { checkSize } from './rules/size'
import { checkFormat } from './rules/format'
import { checkBlur } from './rules/blur'
import { checkSimilarity } from './rules/similarity'
import { checkFace } from './rules/face'

export interface ValidationResult {
  accepted: boolean
  needsReview: boolean
  rejectionReasons: RejectionReason[]
  width?: number
  height?: number
  dhash?: string
  faceCount?: number
  blurScore?: number
}

export async function validateImage(buffer: Buffer, imageId: string): Promise<ValidationResult> {
  const reasons: RejectionReason[] = []
  let needsReview = false
  let width: number | undefined
  let height: number | undefined
  let dhash: string | undefined
  let faceCount: number | undefined
  let blurScore: number | undefined

  // Rule 1 — SIZE: reject if file is too small or image dimensions are too small
  try {
    const result = await checkSize(buffer)
    width = result.width
    height = result.height
    if (!result.passed && result.reason) reasons.push(result.reason)
  } catch (err) {
    console.warn('[validation] SIZE rule error:', (err as Error).message)
    reasons.push({ rule: 'ANALYSIS_ERROR', message: 'Could not check image size', detail: { error: (err as Error).message } })
    needsReview = true
  }

  // Rule 2 — FORMAT: defence-in-depth re-check after HEIC conversion
  try {
    const result = await checkFormat(buffer)
    if (!result.passed && result.reason) reasons.push(result.reason)
  } catch (err) {
    console.warn('[validation] FORMAT rule error:', (err as Error).message)
    needsReview = true
  }

  // Rule 3 — BLUR: reject if the image is too blurry (low sharpness score)
  try {
    const result = await checkBlur(buffer)
    blurScore = result.score
    if (!result.passed && result.reason) reasons.push(result.reason)
  } catch (err) {
    console.warn('[validation] BLUR rule error:', (err as Error).message)
    reasons.push({ rule: 'ANALYSIS_ERROR', message: 'Could not analyse sharpness', detail: { error: (err as Error).message } })
    needsReview = true
  }

  // Rule 4 — SIMILARITY: reject if image is too similar to one already accepted
  try {
    const result = await checkSimilarity(buffer, imageId)
    dhash = result.dhash
    if (!result.passed && result.reason) reasons.push(result.reason)
  } catch (err) {
    console.warn('[validation] SIMILARITY rule error:', (err as Error).message)
    needsReview = true
  }

  // Rules 5 & 6 — FACE: reject if no face, multiple faces, or face too small in frame
  try {
    const result = await checkFace(buffer)
    faceCount = result.faceCount
    if (!result.passed) reasons.push(...result.reasons)
  } catch (err) {
    console.warn('[validation] FACE rule error:', (err as Error).message)
    reasons.push({ rule: 'ANALYSIS_ERROR', message: 'Could not analyse face', detail: { error: (err as Error).message } })
    needsReview = true
  }

  const accepted = reasons.length === 0 && !needsReview

  return { accepted, needsReview, rejectionReasons: reasons, width, height, dhash, faceCount, blurScore }
}
