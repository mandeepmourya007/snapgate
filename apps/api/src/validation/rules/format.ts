import type { RejectionReason } from '@snapgate/shared'

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/heic', 'image/heif'])

export async function checkFormat(
  buffer: Buffer,
): Promise<{ passed: boolean; reason?: RejectionReason }> {
  // file-type v22 is ESM-only — dynamic import required in a CJS module
  const { fileTypeFromBuffer } = await import('file-type')
  const detected = await fileTypeFromBuffer(buffer)

  if (!detected || !ALLOWED.has(detected.mime)) {
    return {
      passed: false,
      reason: {
        rule: 'FORMAT',
        message: `Unsupported format — only JPEG, PNG, and HEIC are accepted${detected ? ` (detected: ${detected.mime})` : ''}`,
        detail: { detectedMime: detected?.mime ?? 'unknown' },
      },
    }
  }
  return { passed: true }
}
