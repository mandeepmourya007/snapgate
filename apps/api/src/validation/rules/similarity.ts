// Rule 3 — SIMILARITY: rejects images that are too similar to an already-accepted photo.
// Uses 64-bit dHash + Hamming distance. Distance 0 = identical, ≤ 8 = near-duplicate.
// Only compares against ACCEPTED images to avoid false positives from previously rejected ones.
import { computeDHash, hammingDistance } from '../helpers/dhash'
import { prisma } from '../../lib/prisma'
import { env } from '../../config/env'
import type { RejectionReason } from '@snapgate/shared'

export async function checkSimilarity(
  buffer: Buffer,
  currentImageId: string,
): Promise<{ passed: boolean; dhash: string; reason?: RejectionReason }> {
  const dhash = await computeDHash(buffer)

  // Brute-force Hamming distance against all accepted hashes — O(n), fine at this scale.
  // At millions of images, this would use band/multi-index hashing or a pgvector index.
  const acceptedImages = await prisma.image.findMany({
    where: { status: 'ACCEPTED', dhash: { not: null }, id: { not: currentImageId } },
    select: { id: true, dhash: true },
  })

  let minDistance = Infinity
  for (const img of acceptedImages) {
    if (!img.dhash) continue
    const dist = hammingDistance(dhash, img.dhash)
    if (dist < minDistance) minDistance = dist
  }

  if (minDistance <= env.SIMILARITY_HAMMING_THRESHOLD) {
    return {
      passed: false,
      dhash,
      reason: {
        rule: 'SIMILARITY',
        message: `Too similar to an existing accepted image (similarity distance: ${minDistance})`,
        detail: { hammingDistance: minDistance, threshold: env.SIMILARITY_HAMMING_THRESHOLD },
      },
    }
  }

  return { passed: true, dhash }
}
