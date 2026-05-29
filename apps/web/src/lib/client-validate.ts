// Client-side file validation — runs before any network request is made.
// Catches obviously wrong files instantly without wasting an API call.
// The server performs the same checks again as defence-in-depth.
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif'])
const ALLOWED_MIME_TYPES  = new Set(['image/jpeg', 'image/png', 'image/heic', 'image/heif'])
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024 // 25 MB

// Returns an error message string if the file is invalid, or null if it's fine
export function validateFile(file: File): string | null {
  const ext  = file.name.split('.').pop()?.toLowerCase() ?? ''
  const mime = file.type.toLowerCase()

  if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIME_TYPES.has(mime)) {
    return `"${file.name}" is not supported. Only JPEG, PNG, and HEIC files are accepted.`
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `"${file.name}" is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum size is 25 MB.`
  }

  return null
}
