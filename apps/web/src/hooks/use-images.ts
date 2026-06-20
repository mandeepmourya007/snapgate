// Fetches and continuously polls the image list every 500ms.
// Splits the results into accepted / rejected / processing buckets for the UI.
import { useState, useEffect, useCallback } from 'react'
import { listImages } from '../api/images'
import type { ImageDto } from '@snapgate/shared'
import { IMAGE_STATUS, PROCESSING_STATUS } from '@snapgate/shared'

const POLL_INTERVAL_MS = 500

// Active pipeline stages — image is still being processed
const ACTIVE_PIPELINE_STAGES: Set<string> = new Set([
  PROCESSING_STATUS.QUEUED,
  PROCESSING_STATUS.CONVERTING,
  PROCESSING_STATUS.COMPRESSING,
  PROCESSING_STATUS.GENERATING_VARIANTS,
])

export function useImages() {
  const [images, setImages] = useState<ImageDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    try {
      const data = await listImages()
      setImages(data)
      setError(null)
    } catch {
      setError('Failed to load images')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetch()
    const intervalId = setInterval(fetch, POLL_INTERVAL_MS)
    return () => clearInterval(intervalId) // clean up on unmount
  }, [fetch])

  // Validation phase — not yet accepted/rejected
  const processing  = images.filter(
    (i) => i.status === IMAGE_STATUS.PENDING || i.status === IMAGE_STATUS.PROCESSING
  )
  const needsReview = images.filter((i) => i.status === IMAGE_STATUS.NEEDS_REVIEW)

  // Pipeline phase — accepted but variants not yet generated
  const pipelineProcessing = images.filter(
    (i) => i.status === IMAGE_STATUS.ACCEPTED &&
      i.processingStatus !== null &&
      ACTIVE_PIPELINE_STAGES.has(i.processingStatus)
  )

  // Fully complete accepted images (COMPLETE or no processingStatus = legacy)
  const accepted = images.filter(
    (i) => i.status === IMAGE_STATUS.ACCEPTED && !ACTIVE_PIPELINE_STAGES.has(i.processingStatus ?? '')
  )

  const rejected = images.filter((i) => i.status === IMAGE_STATUS.REJECTED)

  return { images, accepted, pipelineProcessing, rejected, processing, needsReview, loading, error, refresh: fetch }
}
