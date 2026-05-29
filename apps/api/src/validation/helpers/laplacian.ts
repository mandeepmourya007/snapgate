import sharp from 'sharp'

// Normalise to this size before scoring so results are consistent regardless of source resolution
const BLUR_ANALYSIS_MAX_PX = 512

// Variance of Laplacian — measures image sharpness.
// Higher = sharper. Below env.BLUR_THRESHOLD = blurry.
export async function computeBlurScore(buffer: Buffer): Promise<number> {
  const { data, info } = await sharp(buffer)
    .greyscale()
    .resize(BLUR_ANALYSIS_MAX_PX, BLUR_ANALYSIS_MAX_PX, { fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })

  const { width, height } = info
  const laplacianValues: number[] = []

  // Apply 3×3 Laplacian kernel [0,1,0; 1,-4,1; 0,1,0] to interior pixels only
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x
      const response =
        data[idx - width] +
        data[idx - 1] +
        -4 * data[idx] +
        data[idx + 1] +
        data[idx + width]
      laplacianValues.push(response)
    }
  }

  const n = laplacianValues.length
  if (n === 0) return 0

  const mean = laplacianValues.reduce((sum, v) => sum + v, 0) / n
  const variance = laplacianValues.reduce((sum, v) => sum + (v - mean) ** 2, 0) / n
  return variance
}
