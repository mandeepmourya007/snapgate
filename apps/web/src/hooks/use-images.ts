// Fetches and continuously polls the image list every 1.5 seconds.
// Splits the results into accepted / rejected / processing buckets for the UI.
import { useState, useEffect, useCallback } from 'react'
import { listImages } from '../api/images'
import type { ImageDto } from '@snapgate/shared'

const POLL_INTERVAL_MS = 1500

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

  // Pre-split for the UI — avoids filtering in every render
  const accepted    = images.filter((i) => i.status === 'ACCEPTED')
  const rejected    = images.filter((i) => i.status === 'REJECTED')
  const processing  = images.filter((i) => i.status === 'PENDING' || i.status === 'PROCESSING')
  const needsReview = images.filter((i) => i.status === 'NEEDS_REVIEW')

  return { images, accepted, rejected, processing, needsReview, loading, error, refresh: fetch }
}
