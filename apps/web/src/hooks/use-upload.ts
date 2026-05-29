import { useState, useCallback } from 'react'
import { uploadImage } from '../api/images'
import { validateFile } from '../lib/client-validate'

export interface UploadItem {
  id: string
  file: File
  previewUrl: string                              // object URL for immediate thumbnail preview
  status: 'queued' | 'uploading' | 'done' | 'error'
  error?: string
}

export function useUpload(onSuccess: () => void) {
  const [queue, setQueue] = useState<UploadItem[]>([])
  const [globalError, setGlobalError] = useState<string | null>(null)

  const enqueue = useCallback(
    async (files: File[]) => {
      setGlobalError(null)

      const validFiles: File[] = []
      for (const file of files) {
        const err = validateFile(file)
        if (err) { setGlobalError(err); continue }
        validFiles.push(file)
      }
      if (validFiles.length === 0) return

      const items: UploadItem[] = validFiles.map((file, i) => ({
        id: `${Date.now()}-${i}`,
        file,
        previewUrl: URL.createObjectURL(file),   // immediate local preview before upload completes
        status: 'queued',
      }))

      setQueue((prev) => [...prev, ...items])

      for (const item of items) {
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading' } : q)),
        )
        try {
          await uploadImage(item.file)
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'done' } : q)),
          )
          onSuccess()
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Upload failed'
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'error', error: message } : q)),
          )
        }
      }
    },
    [onSuccess],
  )

  const isUploading = queue.some((q) => q.status === 'uploading' || q.status === 'queued')
  const clearQueue = () => {
    // Revoke object URLs to free memory before clearing
    queue.forEach((q) => URL.revokeObjectURL(q.previewUrl))
    setQueue([])
  }
  const clearError = () => setGlobalError(null)

  return { enqueue, queue, isUploading, globalError, clearQueue, clearError }
}
