// dHash (difference hash) — a perceptual fingerprint for detecting near-duplicate images.
// Two images with a Hamming distance ≤ threshold are considered "too similar".
import sharp from 'sharp'

// Produces a 16-character hex string representing the 64-bit dHash of an image.
// Algorithm: greyscale → shrink to 9×8 → compare each pixel to its right neighbour
// → pack the 64 comparison bits into a hex string.
export async function computeDHash(buffer: Buffer): Promise<string> {
  const { data } = await sharp(buffer)
    .greyscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true })

  let hash = 0n
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const left = data[row * 9 + col]
      const right = data[row * 9 + col + 1]
      hash = (hash << 1n) | (left > right ? 1n : 0n)
    }
  }

  return hash.toString(16).padStart(16, '0')
}

// Counts the number of differing bits between two dHash hex strings (Hamming distance).
// 0 = identical images, 64 = completely different. ≤ 8 means very similar.
export function hammingDistance(a: string, b: string): number {
  let xor = BigInt('0x' + a) ^ BigInt('0x' + b)
  let count = 0
  while (xor) {
    xor &= xor - 1n // clear the lowest set bit
    count++
  }
  return count
}
