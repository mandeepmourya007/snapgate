/**
 * Downloads COUNT portrait photos from thispersondoesnotexist.com and saves
 * them to samples/fixtures/portrait-01.jpg … portrait-N.jpg.
 *
 * Source: https://thispersondoesnotexist.com
 * - 1024×1024 px, JPEG, AI-generated faces
 * - Single face, well-lit, sharp — passes all SnapGate validation rules
 * - No API key required
 *
 * Run once before the load test:
 *   npx tsx scripts/download-fixtures.ts
 */
import { writeFileSync, mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const FIXTURES_DIR = resolve(__dirname, '../samples/fixtures')
const COUNT = Number(process.env.COUNT ?? 20)
const CONCURRENCY = 5   // thispersondoesnotexist.com is rate-limit tolerant in small batches

async function downloadOne(idx: number): Promise<void> {
  const destPath = resolve(FIXTURES_DIR, `portrait-${String(idx).padStart(2, '0')}.jpg`)

  // Cache-busting query param forces a fresh face each request
  const url = `https://thispersondoesnotexist.com/?v=${idx}_${Date.now()}`
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SnapGate-fixture-downloader/1.0)' },
  })

  if (!resp.ok) throw new Error(`HTTP ${resp.status} for portrait-${idx}`)
  const buf = Buffer.from(await resp.arrayBuffer())
  if (buf.length < 10_000) throw new Error(`portrait-${idx} suspiciously small (${buf.length} bytes) — retry`)

  writeFileSync(destPath, buf)
  process.stdout.write(`  [${String(idx).padStart(2, ' ')}/${COUNT}] portrait-${String(idx).padStart(2, '0')}.jpg  ${(buf.length / 1024).toFixed(0)} KB\n`)
}

async function main() {
  mkdirSync(FIXTURES_DIR, { recursive: true })

  console.log(`\nDownloading ${COUNT} AI portrait faces → ${FIXTURES_DIR}`)
  console.log(`Source: thispersondoesnotexist.com  (1024×1024 JPEG, no API key)\n`)

  // Process in small concurrent batches to avoid hammering the server
  for (let batch = 0; batch < COUNT; batch += CONCURRENCY) {
    const indices = Array.from({ length: Math.min(CONCURRENCY, COUNT - batch) }, (_, i) => batch + i + 1)
    await Promise.all(indices.map((i) => downloadOne(i)))
    // Small pause between batches
    if (batch + CONCURRENCY < COUNT) await new Promise((r) => setTimeout(r, 300))
  }

  console.log(`\n✓ ${COUNT} portraits saved.`)
  console.log('Run the load test with:')
  console.log('  npx tsx scripts/load-test.ts\n')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
