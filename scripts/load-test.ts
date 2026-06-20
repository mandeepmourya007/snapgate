/**
 * Load test — submits all images from samples/fixtures/ concurrently,
 * then polls until every job reaches a terminal processingStatus.
 *
 * Pre-requisite: run `npx tsx scripts/download-fixtures.ts` first.
 *
 * Usage:
 *   npx tsx scripts/load-test.ts
 *
 * Optional env:
 *   API_URL=http://localhost:4000   (default)
 *   POLL_INTERVAL_MS=2000           (default)
 */
import { readdirSync, readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const API_URL = process.env.API_URL ?? 'http://localhost:4000'
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS ?? 2000)
const FIXTURES_DIR = resolve(__dirname, '../samples/fixtures')
const TERMINAL_STATUSES = new Set(['COMPLETE', 'FAILED', 'REJECTED', 'NEEDS_REVIEW'])

interface ImageRecord {
  id: string
  status: string
  processingStatus: string | null
  processingError: string | null
}

interface ApiResponse {
  success: boolean
  data: ImageRecord | ImageRecord[]
  pagination?: { total: number }
}

async function uploadImage(filePath: string, fileName: string): Promise<string> {
  const blob = new Blob([readFileSync(filePath)], { type: 'image/jpeg' })
  const form = new FormData()
  form.append('file', blob, fileName)

  const res = await fetch(`${API_URL}/api/v1/images`, {
    method: 'POST',
    body: form,
  })

  if (!res.ok) throw new Error(`Upload failed for ${fileName}: ${res.status}`)
  const json = (await res.json()) as ApiResponse
  const data = json.data as ImageRecord
  return data.id
}

async function fetchStatus(id: string): Promise<ImageRecord> {
  const res = await fetch(`${API_URL}/api/v1/images/${id}`)
  const json = (await res.json()) as ApiResponse
  return json.data as ImageRecord
}

function isTerminal(image: ImageRecord): boolean {
  if (['REJECTED', 'NEEDS_REVIEW'].includes(image.status)) return true
  if (image.status === 'ACCEPTED' && image.processingStatus !== null) {
    return TERMINAL_STATUSES.has(image.processingStatus)
  }
  return false
}

function formatMs(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

function percentile(sorted: number[], p: number): number {
  const idx = Math.ceil((p / 100) * sorted.length) - 1
  return sorted[Math.max(0, idx)]
}

async function main() {
  const files = readdirSync(FIXTURES_DIR)
    .filter((f) => f.endsWith('.jpg') || f.endsWith('.jpeg'))
    .sort()

  if (files.length === 0) {
    console.error(`No images found in ${FIXTURES_DIR}`)
    console.error('Run: npx tsx scripts/download-fixtures.ts')
    process.exit(1)
  }

  console.log(`\n${'='.repeat(60)}`)
  console.log(`SnapGate Load Test`)
  console.log(`API:     ${API_URL}`)
  console.log(`Images:  ${files.length}`)
  console.log(`${'='.repeat(60)}\n`)

  // ── Upload phase (all concurrent) ─────────────────────────────────────────
  const uploadStart = Date.now()
  console.log(`Uploading ${files.length} images concurrently…`)

  const uploadResults = await Promise.allSettled(
    files.map((f) => uploadImage(resolve(FIXTURES_DIR, f), f)),
  )

  const uploadEnd = Date.now()
  const uploadedIds: string[] = []
  let uploadFailed = 0

  for (const result of uploadResults) {
    if (result.status === 'fulfilled') uploadedIds.push(result.value)
    else { console.error(`  Upload error: ${result.reason}`); uploadFailed++ }
  }

  const uploadDuration = uploadEnd - uploadStart
  console.log(`  ${uploadedIds.length} succeeded, ${uploadFailed} failed`)
  console.log(`  Upload phase: ${formatMs(uploadDuration)} (${(uploadedIds.length / (uploadDuration / 1000)).toFixed(1)} uploads/sec)\n`)

  if (uploadedIds.length === 0) {
    console.error('No successful uploads. Aborting.')
    process.exit(1)
  }

  // ── Poll phase ─────────────────────────────────────────────────────────────
  const enqueuedAt = Date.now()
  const startTimes: Record<string, number> = {}
  uploadedIds.forEach((id) => { startTimes[id] = enqueuedAt })

  console.log(`Polling until all ${uploadedIds.length} jobs are terminal…`)

  const finalRecords: Record<string, ImageRecord> = {}
  const latencies: number[] = []

  let pending = uploadedIds.filter((id) => !(id in finalRecords))
  while (pending.length > 0) {
    pending = uploadedIds.filter((id) => !(id in finalRecords))
    if (pending.length === 0) break

    const statuses = await Promise.all(pending.map(fetchStatus))

    for (const img of statuses) {
      if (isTerminal(img)) {
        finalRecords[img.id] = img
        latencies.push(Date.now() - startTimes[img.id])
      }
    }

    pending = uploadedIds.filter((id) => !(id in finalRecords))
    const done = Object.keys(finalRecords).length
    process.stdout.write(`\r  ${done}/${uploadedIds.length} complete`)
    if (pending.length > 0) await new Promise<void>((r) => setTimeout(r, POLL_INTERVAL_MS))
  }

  console.log('\n')

  // ── Report ─────────────────────────────────────────────────────────────────
  const counts = { COMPLETE: 0, REJECTED: 0, NEEDS_REVIEW: 0, FAILED: 0 }
  for (const img of Object.values(finalRecords)) {
    if (img.processingStatus === 'COMPLETE') counts.COMPLETE++
    else if (img.status === 'REJECTED') counts.REJECTED++
    else if (img.status === 'NEEDS_REVIEW') counts.NEEDS_REVIEW++
    else if (img.processingStatus === 'FAILED') counts.FAILED++
  }

  const sorted = latencies.slice().sort((a, b) => a - b)
  const median = percentile(sorted, 50)
  const p95 = percentile(sorted, 95)

  console.log('='.repeat(60))
  console.log('Results')
  console.log('='.repeat(60))
  console.log(`  Total images uploaded : ${uploadedIds.length}`)
  console.log(`  COMPLETE (full pipeline): ${counts.COMPLETE}`)
  console.log(`  REJECTED (validation)  : ${counts.REJECTED}`)
  console.log(`  NEEDS_REVIEW           : ${counts.NEEDS_REVIEW}`)
  console.log(`  FAILED (pipeline error): ${counts.FAILED}`)
  console.log()
  console.log(`  End-to-end latency`)
  console.log(`    median : ${formatMs(median)}`)
  console.log(`    p95    : ${formatMs(p95)}`)
  console.log(`    min    : ${formatMs(sorted[0])}`)
  console.log(`    max    : ${formatMs(sorted[sorted.length - 1])}`)
  console.log()
  console.log(`  Upload throughput: ${(uploadedIds.length / (uploadDuration / 1000)).toFixed(1)} req/s`)
  console.log('='.repeat(60))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
