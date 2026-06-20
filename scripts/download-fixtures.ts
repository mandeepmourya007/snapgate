/**
 * Downloads 50 portrait photos from randomuser.me and saves them to
 * samples/fixtures/portrait-01.jpg … portrait-50.jpg.
 *
 * Run once before the load test:
 *   npx tsx scripts/download-fixtures.ts
 */
import { createWriteStream, mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { pipeline } from 'stream/promises'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const FIXTURES_DIR = resolve(__dirname, '../samples/fixtures')
const COUNT = 50

interface RandomUserResult {
  picture: {
    large: string
  }
}

interface RandomUserResponse {
  results: RandomUserResult[]
}

async function downloadFile(url: string, destPath: string): Promise<void> {
  const resp = await fetch(url)
  if (!resp.ok || !resp.body) throw new Error(`Failed to fetch ${url}: ${resp.status}`)
  const writer = createWriteStream(destPath)
  await pipeline(resp.body as unknown as NodeJS.ReadableStream, writer)
}

async function main() {
  mkdirSync(FIXTURES_DIR, { recursive: true })

  console.log(`Fetching ${COUNT} portrait entries from randomuser.me…`)
  const res = await fetch(`https://randomuser.me/api/?results=${COUNT}&inc=picture&noinfo`)
  if (!res.ok) throw new Error(`randomuser.me API error: ${res.status}`)

  const data = (await res.json()) as RandomUserResponse
  const portraits = data.results.map((r) => r.picture.large)

  console.log(`Downloading ${portraits.length} images to ${FIXTURES_DIR}…`)

  for (let i = 0; i < portraits.length; i++) {
    const idx = String(i + 1).padStart(2, '0')
    const destPath = resolve(FIXTURES_DIR, `portrait-${idx}.jpg`)
    await downloadFile(portraits[i], destPath)
    process.stdout.write(`  [${i + 1}/${portraits.length}] portrait-${idx}.jpg\n`)
  }

  console.log('\nDone. Run the load test with:')
  console.log('  npx tsx scripts/load-test.ts')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
