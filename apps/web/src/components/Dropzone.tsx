import { useRef, useState, useCallback } from 'react'
import type { UploadItem } from '../hooks/use-upload'

interface DropzoneProps {
  onFiles: (files: File[]) => void
  isUploading: boolean
  queue: UploadItem[]
  error: string | null
  onClearError: () => void
}

export function Dropzone({ onFiles, isUploading, queue, error, onClearError }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return
      onClearError()
      onFiles(Array.from(files))
    },
    [onFiles, onClearError],
  )

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      handleFiles(e.dataTransfer.files)
    },
    [handleFiles],
  )

  return (
    <div className="flex flex-col gap-3">
      {/* Drop area */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => !isUploading && inputRef.current?.click()}
        className={`relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed py-8 px-4 transition-all text-center
          ${dragOver ? 'border-brand-500 bg-brand-50' : 'border-gray-300 hover:border-brand-400 hover:bg-gray-50 bg-white'}`}
      >
        <button
          type="button"
          disabled={isUploading}
          className="flex items-center gap-2 rounded-lg bg-brand-500 hover:bg-brand-600 disabled:bg-brand-400 text-white px-5 py-2.5 text-sm font-semibold shadow-sm transition-colors"
        >
          {isUploading ? (
            <>
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
              Uploading…
            </>
          ) : (
            <>📤 Click to upload or drag and drop</>
          )}
        </button>
        <p className="text-xs text-gray-400">PNG, JPG, HEIC up to 25 MB</p>

        {dragOver && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-brand-50/90 text-brand-600 font-semibold text-sm">
            Drop to upload
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.heic,.heif,image/jpeg,image/png,image/heic,image/heif"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center justify-between rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          <span>⚠️ {error}</span>
          <button onClick={onClearError} className="ml-2 text-red-400 hover:text-red-600">✕</button>
        </div>
      )}

      {/* Per-file upload queue */}
      {queue.length > 0 && (
        <div className="flex flex-col gap-1 max-h-48 overflow-y-auto pr-1">
          {queue.map((item) => (
            <div key={item.id} className="flex items-center gap-2.5 rounded-lg bg-gray-50 border border-gray-200 px-2.5 py-2">
              {/* Pre-upload thumbnail preview */}
              <img
                src={item.previewUrl}
                alt=""
                className="h-9 w-9 shrink-0 rounded-md object-cover bg-gray-200"
              />
              <span className="flex-1 truncate text-xs text-gray-700" title={item.file.name}>
                {item.file.name}
              </span>
              {(item.status === 'uploading' || item.status === 'queued') && (
                <svg className="h-4 w-4 shrink-0 animate-spin text-brand-500" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                </svg>
              )}
              {item.status === 'done' && <span className="text-green-500 shrink-0 text-sm">✓</span>}
              {item.status === 'error' && <span className="text-xs text-red-500 shrink-0">Failed</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
