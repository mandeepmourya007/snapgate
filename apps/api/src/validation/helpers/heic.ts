// HEIC/HEIF → JPEG conversion using heic-convert (pure WASM — no native deps).
// sharp's prebuilts do not include HEIC support on macOS arm64 due to libheif licensing,
// so we decode HEIC first then hand the JPEG buffer to sharp for all other processing.
import heicConvert from 'heic-convert'

// Converts a HEIC/HEIF buffer to a JPEG buffer at high quality
export async function convertHeicToJpeg(buffer: Buffer): Promise<Buffer> {
  const result = await heicConvert({
    buffer: new Uint8Array(buffer),
    format: 'JPEG',
    quality: 0.92,
  })
  return Buffer.from(result)
}

// Returns true if the MIME type is HEIC or HEIF
export function isHeic(mimeType: string): boolean {
  return mimeType === 'image/heic' || mimeType === 'image/heif'
}
