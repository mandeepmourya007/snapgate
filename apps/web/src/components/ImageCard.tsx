import { useState, useEffect } from 'react'
import type { ImageDto, ValidationRule } from '@snapgate/shared'
import { IMAGE_STATUS, PROCESSING_STATUS } from '@snapgate/shared'
import { getPresignedUrl, deleteImage } from '../api/images'
import { VariantsModal } from './VariantsModal'

// Short label shown below the card (Aragon style)
const SHORT_LABEL: Record<ValidationRule, string> = {
  SIZE:           'Image too small',
  FORMAT:         'Unsupported format',
  BLUR:           'Blurry face detected',
  SIMILARITY:     'Too similar to another upload',
  FACE_SIZE:      'Face is too far away',
  FACE_COUNT:     'Too many or no faces',
  ANALYSIS_ERROR: 'Could not analyse',
}

// Detailed tooltip (Aragon style)
const TOOLTIP: Record<ValidationRule, string> = {
  SIZE:           'The image is too small. Please upload a higher resolution photo.',
  FORMAT:         'This file format is not supported. Please use JPEG, PNG, or HEIC.',
  BLUR:           'Blurry face detected. Please ensure your photo is in sharp focus.',
  SIMILARITY:     'This photo is too similar to one you already uploaded. Please use a different photo.',
  FACE_SIZE:      'Face is too far from the camera. Please ensure the face is at an appropriate distance.',
  FACE_COUNT:     'Multiple faces detected, or no face found. Please upload a solo portrait.',
  ANALYSIS_ERROR: 'We could not analyse this image. Please try a different photo.',
}

const ACTIVE_PIPELINE: Set<string> = new Set([
  PROCESSING_STATUS.QUEUED,
  PROCESSING_STATUS.CONVERTING,
  PROCESSING_STATUS.COMPRESSING,
  PROCESSING_STATUS.GENERATING_VARIANTS,
])

const PIPELINE_LABEL: Record<string, string> = {
  [PROCESSING_STATUS.QUEUED]: 'Queued…',
  [PROCESSING_STATUS.CONVERTING]: 'Converting…',
  [PROCESSING_STATUS.COMPRESSING]: 'Compressing…',
  [PROCESSING_STATUS.GENERATING_VARIANTS]: 'Generating variants…',
  [PROCESSING_STATUS.COMPLETE]: 'Variants ready',
  [PROCESSING_STATUS.FAILED]: 'Processing failed',
}

interface ImageCardProps {
  image: ImageDto
  onDeleted: () => void
}

export function ImageCard({ image, onDeleted }: ImageCardProps) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [tooltip, setTooltip] = useState(false)
  const [showVariants, setShowVariants] = useState(false)

  const isTerminal = (
    image.status === IMAGE_STATUS.ACCEPTED ||
    image.status === IMAGE_STATUS.REJECTED ||
    image.status === IMAGE_STATUS.NEEDS_REVIEW
  )
  const isProcessing = image.status === IMAGE_STATUS.PENDING || image.status === IMAGE_STATUS.PROCESSING
  const isRejected = image.status === IMAGE_STATUS.REJECTED || image.status === IMAGE_STATUS.NEEDS_REVIEW

  const isPipelineActive = image.status === IMAGE_STATUS.ACCEPTED && image.processingStatus !== null && ACTIVE_PIPELINE.has(image.processingStatus)
  const isPipelineComplete = image.status === IMAGE_STATUS.ACCEPTED && image.processingStatus === PROCESSING_STATUS.COMPLETE
  const isPipelineFailed = image.status === IMAGE_STATUS.ACCEPTED && image.processingStatus === PROCESSING_STATUS.FAILED

  const primaryReason = image.rejectionReasons?.[0]
  const shortLabel = primaryReason ? SHORT_LABEL[primaryReason.rule] ?? primaryReason.rule : null
  const tooltipMsg = primaryReason ? TOOLTIP[primaryReason.rule] ?? primaryReason.message : null

  useEffect(() => {
    if (!isTerminal) return
    const variant = image.s3KeyConverted ? 'converted' : 'original'
    getPresignedUrl(image.id, variant).then(setThumbUrl).catch(() => null)
  }, [image.id, image.status, image.s3KeyConverted, isTerminal])

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setDeleting(true)
    try {
      await deleteImage(image.id)
      onDeleted()
    } catch {
      setDeleting(false)
    }
  }

  return (
    <>
    {showVariants && (
      <VariantsModal
        imageId={image.id}
        imageName={image.originalName}
        onClose={() => setShowVariants(false)}
      />
    )}
    <div className="flex flex-col gap-1.5 animate-slide-up">
      {/* Square card — click to view variants if pipeline complete */}
      <div
        className={`relative aspect-square w-full overflow-hidden rounded-xl bg-gray-100 ${
          isPipelineComplete ? 'cursor-pointer' : ''
        }`}
        role={isPipelineComplete ? 'button' : undefined}
        tabIndex={isPipelineComplete ? 0 : undefined}
        onClick={() => isPipelineComplete && setShowVariants(true)}
        onKeyDown={(e) => { if (isPipelineComplete && (e.key === 'Enter' || e.key === ' ')) setShowVariants(true) }}
      >
        {/* Thumbnail */}
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={image.originalName}
            className="h-full w-full object-cover"
            onError={() => setThumbUrl(null)}
          />
        ) : isProcessing ? (
          <div className="flex h-full w-full items-center justify-center">
            <svg className="h-8 w-8 animate-spin text-gray-300" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg>
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center text-gray-300 text-3xl">🖼</div>
        )}

        {/* Rejected overlay — slightly darkened */}
        {isRejected && thumbUrl && (
          <div className="absolute inset-0 bg-black/10 rounded-xl" />
        )}

        {/* Delete button — top-right white circle */}
        {isTerminal && (
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 hover:bg-white shadow text-gray-500 hover:text-red-500 transition-colors disabled:opacity-50"
            title="Delete"
          >
            {deleting ? (
              <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
            ) : (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            )}
          </button>
        )}

        {/* HEIC converted badge */}
        {image.s3KeyConverted && isTerminal && !isPipelineActive && (
          <span className="absolute left-2 bottom-2 rounded-md bg-black/60 text-white text-[10px] px-1.5 py-0.5">
            HEIC→JPEG
          </span>
        )}

        {/* Pipeline status overlay — active stages */}
        {isPipelineActive && image.processingStatus && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 rounded-xl">
            <svg className="h-6 w-6 animate-spin text-white mb-1.5" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg>
            <span className="text-white text-[10px] font-semibold text-center px-2">
              {PIPELINE_LABEL[image.processingStatus]}
            </span>
          </div>
        )}

        {/* Pipeline complete badge */}
        {isPipelineComplete && (
          <span className="absolute left-2 bottom-2 rounded-md bg-green-600/90 text-white text-[10px] px-1.5 py-0.5 font-medium">
            ✓ Variants ready
          </span>
        )}

        {/* Pipeline failed badge */}
        {isPipelineFailed && (
          <span className="absolute left-2 bottom-2 rounded-md bg-red-600/90 text-white text-[10px] px-1.5 py-0.5 font-medium">
            ⚠ Processing failed
          </span>
        )}

        {/* Tooltip on rejected cards */}
        {isRejected && tooltip && tooltipMsg && (
          <div className="absolute inset-x-2 bottom-2 rounded-xl bg-gray-900/95 text-white p-3 text-xs shadow-xl animate-fade-in z-10">
            <div className="flex items-center gap-1.5 font-semibold mb-1">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white text-[9px]">✕</span>
              Try again
            </div>
            <p className="leading-snug text-gray-200">{tooltipMsg}</p>
          </div>
        )}
      </div>

      {/* Rejection label below card — underlined, hoverable */}
      {isRejected && shortLabel && (
        <button
          className="text-center text-xs text-gray-600 underline underline-offset-2 hover:text-gray-900 transition-colors leading-tight"
          onMouseEnter={() => setTooltip(true)}
          onMouseLeave={() => setTooltip(false)}
          onClick={() => setTooltip((v) => !v)}
        >
          {shortLabel}
        </button>
      )}

      {/* Variants click hint on complete cards */}
      {isPipelineComplete && (
        <button
          className="text-center text-[10px] text-blue-500 hover:text-blue-700 transition-colors leading-tight"
          onClick={() => setShowVariants(true)}
        >
          View 3 variants ↗
        </button>
      )}
    </div>
    </>
  )
}
