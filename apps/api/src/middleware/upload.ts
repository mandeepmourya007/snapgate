// Multer configuration for file uploads.
// Uses memory storage so the file buffer is available for magic-byte validation
// before anything is written to disk or S3.
import multer from 'multer'

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25_000_000, // 25 MB — matches the client-side validation in the frontend
    files: 1,             // one file per request
  },
})
