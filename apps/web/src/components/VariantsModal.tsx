import { useState, useEffect } from 'react'
import type { ImageVariantDto } from '@snapgate/shared'
import { VARIANT_TYPE } from '@snapgate/shared'
import { getVariants } from '../api/images'

interface VariantsModalProps {
  imageId: string
  imageName: string
  onClose: () => void
}

const VARIANT_LABEL: Record<string, string> = {
  [VARIANT_TYPE.THUMBNAIL]: 'Thumbnail',
  [VARIANT_TYPE.WEB]: 'Web',
  [VARIANT_TYPE.FULL]: 'Full',
}

const VARIANT_DESC: Record<string, string> = {
  [VARIANT_TYPE.THUMBNAIL]: '150 × 150 — avatars, grid previews',
  [VARIANT_TYPE.WEB]: '≤ 800px wide — standard display',
  [VARIANT_TYPE.FULL]: 'Original resolution — high-quality output',
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function VariantsModal({ imageId, imageName, onClose }: VariantsModalProps) {
  const [variants, setVariants] = useState<ImageVariantDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getVariants(imageId)
      .then(setVariants)
      .catch(() => setError('Failed to load variants — check the API is running'))
      .finally(() => setLoading(false))
  }, [imageId])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Image Variants</h2>
            <p className="text-xs text-gray-400 truncate max-w-xs mt-0.5">{imageName}</p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {loading && (
            <div className="flex items-center justify-center py-12 text-gray-400 gap-2 text-sm">
              <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
              Loading variants…
            </div>
          )}

          {error && (
            <p className="text-center text-sm text-red-500 py-12">{error}</p>
          )}

          {!loading && !error && variants.length === 0 && (
            <p className="text-center text-sm text-gray-400 py-12">
              No variants yet — pipeline may still be processing.
            </p>
          )}

          {!loading && !error && variants.length > 0 && (
            <div className="grid grid-cols-3 gap-4">
              {variants.map((v) => (
                <a
                  key={v.id}
                  href={v.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex flex-col gap-2 rounded-xl border border-gray-200 hover:border-blue-300 hover:shadow-md transition-all overflow-hidden"
                >
                  {/* Preview */}
                  <div className="aspect-square bg-gray-50 overflow-hidden">
                    <img
                      src={v.url}
                      alt={`${VARIANT_LABEL[v.variantType]} variant`}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  </div>

                  {/* Info */}
                  <div className="px-3 pb-3">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-xs font-bold text-gray-800">
                        {VARIANT_LABEL[v.variantType]}
                      </span>
                      <span className="text-[10px] text-green-600 font-medium bg-green-50 px-1.5 py-0.5 rounded">
                        {v.compressionRatio.toFixed(1)}×
                      </span>
                    </div>
                    <p className="text-[10px] text-gray-400 leading-tight">
                      {VARIANT_DESC[v.variantType]}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] text-gray-500">
                      <span>{v.width} × {v.height}px</span>
                      <span>·</span>
                      <span>{formatBytes(v.sizeBytes)}</span>
                    </div>
                    <p className="mt-1 text-[10px] text-blue-500 group-hover:underline">
                      Open full size ↗
                    </p>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        {!loading && variants.length > 0 && (
          <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 text-xs text-gray-400">
            Presigned URLs expire in 5 minutes · Click any variant to open in a new tab
          </div>
        )}
      </div>
    </div>
  )
}
