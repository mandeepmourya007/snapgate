import { useState, useEffect } from 'react'
import { useImages } from './hooks/use-images'
import { useUpload } from './hooks/use-upload'
import { Dropzone } from './components/Dropzone'
import { ImageCard } from './components/ImageCard'
import { ProgressBar } from './components/ProgressBar'
import { Toast } from './components/Toast'

const TARGET = 10

function Accordion({ title, icon, defaultOpen = false, children }: {
  title: string; icon: 'check' | 'block'; defaultOpen?: boolean; children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          {icon === 'check' ? (
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-green-400 text-green-500 text-xs font-bold">✓</span>
          ) : (
            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-red-400 text-red-400 text-xs font-bold">⊘</span>
          )}
          <span className="font-semibold text-gray-800">{title}</span>
        </div>
        <svg className={`h-5 w-5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && <div className="border-t border-gray-100 px-5 py-4 text-sm text-gray-600">{children}</div>}
    </div>
  )
}

export default function App() {
  const { accepted, pipelineProcessing, rejected, processing, needsReview, loading, error, refresh } = useImages()
  const [toast, setToast] = useState<string | null>(null)

  const { enqueue, queue, isUploading, globalError, clearError } = useUpload(() => {
    refresh()
  })

  const inFlight = [...processing, ...needsReview]
  const allProcessed = [...accepted, ...pipelineProcessing, ...rejected]
  const showVerifying = isUploading || inFlight.length > 0 || pipelineProcessing.length > 0

  // Show success toast once per upload batch — only when all queued jobs finished AND at least one was accepted
  const allQueueDone = queue.length > 0 && queue.every((q) => q.status === 'done' || q.status === 'error')
  useEffect(() => {
    if (allQueueDone && accepted.length >= 1 && !isUploading && inFlight.length === 0) {
      setToast('Your photos have been successfully uploaded!')
    }
  }, [allQueueDone]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* ── Left sidebar ── */}
      <aside className="w-80 shrink-0 flex flex-col gap-5 border-r border-gray-200 bg-white px-6 py-8">
        {/* Logo */}
        <div className="flex items-center gap-2">
          <span className="text-2xl">🚪</span>
          <span className="text-base font-bold text-gray-900 tracking-tight">SnapGate</span>
        </div>

        {/* Heading */}
        <div>
          <h1 className="text-2xl font-bold text-gray-900 leading-tight">Upload photos</h1>
          <p className="mt-2 text-sm text-gray-500 leading-relaxed">
            Select at least <strong className="text-gray-900">6 of your best photos.</strong>{' '}
            Uploading a mix of close-ups, selfies and mid-range shots can help the AI better
            capture your face and body type.
          </p>
        </div>

        {/* Dropzone + queue */}
        <Dropzone
          onFiles={enqueue}
          isUploading={isUploading}
          queue={queue}
          error={globalError}
          onClearError={clearError}
        />

        {isUploading && (
          <p className="text-xs text-gray-400 text-center">It can take up to 1 minute to upload</p>
        )}
      </aside>

      {/* ── Main panel ── */}
      <main className="flex-1 flex flex-col min-h-screen overflow-y-auto">
        {/* Header row */}
        <div className="sticky top-0 z-10 bg-white border-b border-gray-200 px-8 py-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-semibold text-gray-800">Uploaded Images</h2>
            <span className="text-sm font-semibold text-gray-500">
              <span className="text-gray-900 font-bold">{accepted.length}</span> of {TARGET}
            </span>
          </div>
          <ProgressBar accepted={accepted.length} target={TARGET} />
        </div>

        <div className="flex-1 px-8 py-6 flex flex-col gap-6">
          {/* API error banner */}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700 flex items-center gap-2">
              <span className="text-red-500 font-bold">⚠</span>
              {error} — make sure the API is running on port 4000.
              <button onClick={refresh} className="ml-auto text-red-600 underline hover:text-red-800">Retry</button>
            </div>
          )}

          {/* Initial loading skeleton */}
          {loading && !error && (
            <div className="flex items-center justify-center py-16 text-gray-400 text-sm gap-2">
              <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
              Loading images…
            </div>
          )}

          {/* Verifying banner */}
          {showVerifying && (
            <div className="rounded-xl border border-blue-100 bg-blue-50 px-5 py-3 text-sm text-blue-700 animate-fade-in">
              ✨ You're almost there! We're just verifying the quality of your uploads to make sure you get the best results.
            </div>
          )}

          {/* Validation-phase processing grid */}
          {inFlight.length > 0 && (
            <div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {inFlight.map((img) => (
                  <ImageCard key={img.id} image={img} onDeleted={refresh} />
                ))}
              </div>
            </div>
          )}

          {/* Pipeline-phase processing grid — ACCEPTED but variants still being generated */}
          {pipelineProcessing.length > 0 && (
            <div>
              <p className="text-xs font-medium text-blue-600 mb-2 uppercase tracking-wide">
                ⚙ Generating variants ({pipelineProcessing.length})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {pipelineProcessing.map((img) => (
                  <ImageCard key={img.id} image={img} onDeleted={refresh} />
                ))}
              </div>
            </div>
          )}

          {/* Accordions — show when there are images */}
          {allProcessed.length > 0 && (
            <>
              {/* Accepted section */}
              {accepted.length > 0 && (
                <Accordion title={`Accepted Photos (${accepted.length})`} icon="check" defaultOpen>
                  <p className="mb-4 text-gray-500">
                    These images passed our scoring test and variants have been generated. Ready for AI processing.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {accepted.map((img) => (
                      <ImageCard key={img.id} image={img} onDeleted={refresh} />
                    ))}
                  </div>
                </Accordion>
              )}

              {/* Rejected section */}
              {rejected.length > 0 && (
                <Accordion title="Some Photos Didn't Meet Our Guidelines" icon="block" defaultOpen>
                  <p className="mb-4 text-gray-500">
                    {accepted.length >= 6
                      ? `You can move to the next step as you've uploaded ${accepted.length} good photos. Replacing these is optional.`
                      : `Please replace these photos or upload more to reach 6 accepted photos.`}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {rejected.map((img) => (
                      <ImageCard key={img.id} image={img} onDeleted={refresh} />
                    ))}
                  </div>
                </Accordion>
              )}

              {/* Photo requirements / restrictions accordions */}
              <Accordion title="Photo Requirements" icon="check">
                <ul className="space-y-1.5 list-none">
                  {['Single face clearly visible', 'Well-lit, sharp image', 'Minimum 100×100px resolution', 'File size at least 10 KB', 'JPEG, PNG, or HEIC format'].map((r) => (
                    <li key={r} className="flex items-center gap-2 text-gray-600">
                      <span className="text-green-500">✓</span> {r}
                    </li>
                  ))}
                </ul>
              </Accordion>
              <Accordion title="Photo Restrictions" icon="block">
                <ul className="space-y-1.5 list-none">
                  {['No group photos', 'No blurry or out-of-focus images', 'No duplicate or near-identical photos', 'Face must fill at least 3% of the image', 'No face too far from camera'].map((r) => (
                    <li key={r} className="flex items-center gap-2 text-gray-600">
                      <span className="text-red-400">✕</span> {r}
                    </li>
                  ))}
                </ul>
              </Accordion>
            </>
          )}

          {/* Photo req/restrictions shown when empty too */}
          {allProcessed.length === 0 && inFlight.length === 0 && (
            <>
              <Accordion title="Photo Requirements" icon="check" defaultOpen={false}>
                <ul className="space-y-1.5">
                  {['Single face clearly visible', 'Well-lit, sharp image', 'Minimum 100×100px resolution', 'File size at least 10 KB', 'JPEG, PNG, or HEIC format'].map((r) => (
                    <li key={r} className="flex items-center gap-2 text-gray-600">
                      <span className="text-green-500">✓</span> {r}
                    </li>
                  ))}
                </ul>
              </Accordion>
              <Accordion title="Photo Restrictions" icon="block" defaultOpen={false}>
                <ul className="space-y-1.5">
                  {['No group photos', 'No blurry or out-of-focus images', 'No duplicate or near-identical photos', 'Face must fill at least 3% of the image', 'No face too far from camera'].map((r) => (
                    <li key={r} className="flex items-center gap-2 text-gray-600">
                      <span className="text-red-400">✕</span> {r}
                    </li>
                  ))}
                </ul>
              </Accordion>
            </>
          )}
        </div>
      </main>

      {/* Toast */}
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </div>
  )
}
