// Image domain types shared between the API and the frontend.

// All possible lifecycle states of an image
export type ImageStatus = 'PENDING' | 'PROCESSING' | 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW'

// Pipeline processing stages — only populated on ACCEPTED images
export type ProcessingStatus =
  | 'QUEUED'
  | 'CONVERTING'
  | 'COMPRESSING'
  | 'GENERATING_VARIANTS'
  | 'COMPLETE'
  | 'FAILED'

// Size variant produced by the variants worker
export type VariantType = 'THUMBNAIL' | 'WEB' | 'FULL'

// A single generated variant returned by GET /images/:id/variants
export interface ImageVariantDto {
  id: string
  imageId: string
  variantType: VariantType
  s3Key: string
  format: string        // "image/jpeg"
  width: number
  height: number
  sizeBytes: number
  compressionRatio: number
  createdAt: string
  url: string           // presigned S3 URL (5 min TTL), added by the API
}

// The validation rule that caused a rejection
export type ValidationRule =
  | 'SIZE'           // file too small or resolution too low
  | 'FORMAT'         // not JPEG, PNG, or HEIC
  | 'SIMILARITY'     // too similar to an existing accepted image
  | 'BLUR'           // image is too blurry
  | 'FACE_SIZE'      // face detected but too small in the frame
  | 'FACE_COUNT'     // no face or multiple faces detected
  | 'ANALYSIS_ERROR' // an analyser threw unexpectedly — image needs manual review

// A single reason why an image was rejected, with a human-readable message
export interface RejectionReason {
  rule: ValidationRule
  message: string
  detail?: Record<string, unknown>
}

// Full image record returned by the API
export interface ImageDto {
  id: string
  originalName: string
  mimeType: string
  sizeBytes: number
  width: number | null
  height: number | null
  s3KeyOriginal: string
  s3KeyConverted: string | null   // populated when a HEIC file was converted to JPEG
  convertedMime: string | null
  dhash: string | null            // 64-bit dHash hex string for similarity detection
  faceCount: number | null
  blurScore: number | null        // variance-of-Laplacian; higher = sharper
  status: ImageStatus
  rejectionReasons: RejectionReason[] | null
  // Pipeline fields — only populated on ACCEPTED images
  processingStatus: ProcessingStatus | null
  processingError: string | null
  s3KeyMaster: string | null      // EXIF-stripped canonical master JPEG
  s3KeyCompressed: string | null  // q85 production JPEG
  compressionRatio: number | null // masterSize / compressedSize
  createdAt: string
  updatedAt: string
}

// Minimal response returned immediately after upload (before validation completes)
export interface UploadResponseDto {
  id: string
  status: ImageStatus
}
