# SnapGate — AI Photo Quality Gate

> A full-stack image ingestion and media processing pipeline that validates selfies and generates optimised image variants before they enter an AI headshot generation system. Built as a take-home showcase for Aragon AI.

---

## What it does

Users upload JPEG / PNG / HEIC photos. Every image is immediately accepted into a queue and processed asynchronously through a **two-phase pipeline**:

**Phase 1 — Validation** (6 rules, cheap → expensive):

| # | Rule | Rejection message example |
|---|---|---|
| 1 | **Too small** | `Image too small — 80×60px uploaded, minimum is 100×100px` |
| 2 | **Wrong format** | `Unsupported format — only JPEG, PNG, and HEIC are accepted` |
| 3 | **Blurry** | `Image is too blurry — sharpness score 42, minimum is 80` |
| 4 | **Too similar to existing** | `Too similar to an existing accepted image (similarity distance: 3)` |
| 5 | **Face too small** | `Face too small — fills ~2% of image, minimum is 3%` |
| 6 | **Multiple / no faces** | `Multiple faces detected (3 faces found)` / `No face detected in the image` |

**Phase 2 — Media Processing Pipeline** (ACCEPTED images only):

| Stage | Worker | What it does |
|---|---|---|
| `QUEUED` | — | Enqueued for conversion after validation |
| `CONVERTING` | `apps/conversion` | Strip EXIF, convert to sRGB, re-encode at q92 → canonical master JPEG |
| `COMPRESSING` | `apps/compression` | mozjpeg q85 compression → significant file size reduction |
| `GENERATING_VARIANTS` | `apps/variants` | Generate THUMBNAIL (150×150), WEB (≤800px), FULL (original resolution) |
| `COMPLETE` | — | All 3 variants stored in S3 with presigned URLs available |

---

## Architecture

```
Browser (Vite + React)
  │  POST /api/v1/images (multipart)
  │  GET  /api/v1/images          (polls every 1.5s)
  │  GET  /api/v1/images/:id/variants
  ▼
Express API
  │  magic-byte check (file-type)
  │  stream → MinIO  originals/<uuid>.ext
  │  insert PENDING row → Postgres
  │  enqueue → image-validation (BullMQ)
  └──► 202 Accepted { id }

Validation Worker  (apps/api — npm run worker)
  │  HEIC → JPEG (heic-convert, pure WASM)
  │  6 rules (each isolated try/catch)
  │  ACCEPTED → processingStatus=QUEUED
  │  enqueue → image-conversion
  └──► REJECTED / NEEDS_REVIEW → done

Conversion Worker  (apps/conversion — npm run worker)
  │  fetch original (or HEIC-converted) from MinIO
  │  toColorspace('srgb') + jpeg q92 → masters/<uuid>.jpg
  │  processingStatus=COMPRESSING
  └──► enqueue → image-compression

Compression Worker  (apps/compression — npm run worker)
  │  fetch master JPEG from MinIO
  │  mozjpeg q85 → compressed/<uuid>.jpg
  │  processingStatus=GENERATING_VARIANTS
  └──► enqueue → image-variants

Variants Worker  (apps/variants — npm run worker)
  │  fetch compressed JPEG from MinIO
  │  generate THUMBNAIL / WEB / FULL via sharp
  │  upload → variants/<uuid>/thumbnail.jpg etc.
  │  upsert ImageVariant rows (idempotent)
  └──► processingStatus=COMPLETE

Infrastructure (Docker)
  postgres:14  ·  redis:7  ·  minio/minio
```

### Key architectural decisions

| Decision | Rationale |
|---|---|
| **4 BullMQ queues, 4 workers** | Each stage is independently scalable and restartable. A failed compression job doesn't block validation. Retry + exponential back-off on every queue. |
| **`@snapgate/db` shared Prisma package** | Single source of truth for schema and generated client. All workers import `prisma` from `packages/db` — no schema drift between services. |
| **Job idempotency via `jobId`** | Every job uses `jobId = "<stage>-<imageId>"`. Re-running or retrying a job is safe — BullMQ deduplicates by `jobId`. |
| **`processingStatus` state machine** | DB column tracks exact pipeline stage (`QUEUED → CONVERTING → COMPRESSING → GENERATING_VARIANTS → COMPLETE / FAILED`). Frontend polls and shows real-time stage labels. |
| **MinIO (S3-compatible)** | Zero cloud account needed; real `@aws-sdk/client-s3` code — swap `S3_ENDPOINT` for production S3. Private bucket + presigned GET URLs (300s expiry). |
| **`heic-convert` (pure WASM)** | sharp's prebuilts don't decode HEIC on macOS arm64. `heic-convert` is pure JS/WASM, installs clean on Node 22 / Apple Silicon. |
| **`@vladmandic/face-api` + WASM tfjs** | `@tensorflow/tfjs-node` has no prebuilt for Node 22 on arm64. The WASM backend requires no native compilation. |
| **`file-type` magic-byte check** | Validates actual buffer bytes, not client Content-Type. Defence-in-depth at upload and worker boundaries. |
| **Polling (1.5s) over WebSockets** | Bulletproof for demos; no dropped sockets. Documented as the production upgrade path. |

---

## Monorepo layout

```
snapgate/
  apps/
    api/          Express + Prisma + validation BullMQ worker
    conversion/   BullMQ worker — EXIF strip, sRGB, q92 master JPEG
    compression/  BullMQ worker — mozjpeg q85 compression
    variants/     BullMQ worker — THUMBNAIL / WEB / FULL variant generation
    web/          Vite + React + Tailwind
  packages/
    db/           Shared Prisma schema + generated client (@snapgate/db)
    shared/       Zod schemas, TypeScript types, constants (@snapgate/shared)
  scripts/
    download-fixtures.ts   Download 50 portrait fixtures from randomuser.me
    load-test.ts           Concurrent upload + end-to-end latency report
  docker-compose.yml       postgres:14 · redis:7 · minio
  samples/                 Curated QA images (one per validation rule)
  samples/fixtures/        Load test portrait downloads (gitignored)
```

---

## DB schema

### `Image` model (extended)

| Field | Type | Description |
|---|---|---|
| `id` | UUID | Primary key |
| `status` | `ImageStatus` | `PENDING \| PROCESSING \| ACCEPTED \| REJECTED \| NEEDS_REVIEW` |
| `processingStatus` | `ProcessingStatus?` | `QUEUED \| CONVERTING \| COMPRESSING \| GENERATING_VARIANTS \| COMPLETE \| FAILED` |
| `processingError` | `String?` | Last worker error message (if FAILED) |
| `s3KeyOriginal` | `String` | `originals/<uuid>.ext` |
| `s3KeyConverted` | `String?` | `converted/<uuid>.jpg` (HEIC source only) |
| `s3KeyMaster` | `String?` | `masters/<uuid>.jpg` (q92 canonical) |
| `s3KeyCompressed` | `String?` | `compressed/<uuid>.jpg` (mozjpeg q85) |
| `compressionRatio` | `Float?` | master size / compressed size |

### `ImageVariant` model (new)

| Field | Type | Description |
|---|---|---|
| `id` | UUID | Primary key |
| `imageId` | UUID | FK → Image (cascade delete) |
| `variantType` | `VariantType` | `THUMBNAIL \| WEB \| FULL` |
| `s3Key` | `String` | `variants/<uuid>/<type>.jpg` |
| `format` | `String` | `image/jpeg` |
| `width` / `height` | `Int` | Pixel dimensions |
| `sizeBytes` | `Int` | File size |
| `compressionRatio` | `Float` | compressed / variant size |

---

## Running locally

### Prerequisites
- Node.js v20+ (tested on v22.18.0)
- Docker Desktop (or Colima) running

---

### Step 1 — Install dependencies *(one time)*
```bash
# from the snapgate/ root
npm install
```

---

### Step 2 — Environment files *(one time)*
```bash
# API (required)
cd apps/api && cp .env.example .env

# Pipeline workers — same values as the API
cp apps/api/.env apps/conversion/.env
cp apps/api/.env apps/compression/.env
cp apps/api/.env apps/variants/.env
```

The `.env` is pre-filled with Docker defaults — **no changes needed** for local dev:

| Variable | Value | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgresql://snapgate:snapgate_dev@localhost:5433/snapgate` | Docker Postgres (port **5433**) |
| `REDIS_URL` | `redis://:redis_dev@localhost:6380` | Docker Redis (port **6380**) |
| `S3_ENDPOINT` | `http://localhost:9000` | Docker MinIO S3 API |
| `S3_ACCESS_KEY_ID` | `snapgate_minio` | MinIO root user |
| `S3_SECRET_ACCESS_KEY` | `snapgate_minio_dev` | MinIO root password |
| `S3_BUCKET_NAME` | `snapgate-images` | Created automatically on first start |
| `S3_REGION` | `us-east-1` | Required by AWS SDK (MinIO ignores it) |
| `PORT` | `4000` | Express API port |
| `CORS_ORIGIN` | `http://localhost:5173` | Vite dev server URL |
| `MIN_FILE_SIZE_BYTES` | `10240` | Reject images smaller than 10 KB |
| `MIN_IMAGE_WIDTH` | `100` | Reject images narrower than 100 px |
| `MIN_IMAGE_HEIGHT` | `100` | Reject images shorter than 100 px |
| `BLUR_THRESHOLD` | `80` | Variance-of-Laplacian; below = blurry |
| `SIMILARITY_HAMMING_THRESHOLD` | `8` | dHash distance; at/below = too similar |
| `FACE_MIN_AREA_RATIO` | `0.03` | Face box must fill ≥ 3% of image area |
| `WORKER_CONCURRENCY` | auto (CPUs−1) | Pipeline worker concurrency (conversion/compression/variants) |

---

### Step 3 — Start infrastructure
```bash
# from snapgate/ root — starts Postgres, Redis, MinIO
docker compose up -d
docker compose ps
# All three containers should show (healthy)
```

---

### Step 4 — Run DB migration *(one time)*
```bash
cd apps/api
npm run db:migrate
# "Your database is now in sync with your schema."
```

---

### Step 5 — Start the API  *(Terminal 1)*
```bash
cd apps/api && npm run dev
# → API running on http://localhost:4000
```
```bash
curl http://localhost:4000/health
# {"ok":true}
```

---

### Step 6 — Start the validation worker  *(Terminal 2)*
```bash
cd apps/api && npm run worker
# [worker] face model ready
# [worker] snapgate validation worker running
```

> ⚠️ Without this worker, uploads stay `PENDING` indefinitely.

---

### Step 7 — Start the pipeline workers  *(Terminals 3, 4, 5)*
```bash
# Terminal 3
cd apps/conversion && npm run worker
# [conversion] worker running (concurrency=N)

# Terminal 4
cd apps/compression && npm run worker
# [compression] worker running (concurrency=N)

# Terminal 5
cd apps/variants && npm run worker
# [variants] worker running (concurrency=N)
```

> ⚠️ Without these workers, ACCEPTED images stay at `processingStatus=QUEUED` and no variants are generated.

---

### Step 8 — Start the frontend  *(Terminal 6)*
```bash
cd apps/web && npm run dev
# → UI on http://localhost:5173
```

---

### ✅ All services running

| Service | URL / Command |
|---|---|
| **Frontend UI** | http://localhost:5173 |
| **API** | http://localhost:4000 |
| **API Health** | http://localhost:4000/health |
| **MinIO Console** | http://localhost:9001 (`snapgate_minio` / `snapgate_minio_dev`) |
| **Validation worker** | `cd apps/api && npm run worker` |
| **Conversion worker** | `cd apps/conversion && npm run worker` |
| **Compression worker** | `cd apps/compression && npm run worker` |
| **Variants worker** | `cd apps/variants && npm run worker` |

---

### Stopping everything
```bash
docker compose down
# Ctrl+C each terminal process
```

---

### Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` fails with native build error | `@tensorflow/tfjs-node` must **not** be installed — the project uses pure-WASM tfjs deliberately |
| Port 5432 / 6379 already in use | Expected — project uses 5433 / 6380 to avoid conflicts |
| Images stuck at `PENDING` | Validation worker (Step 6) is not running |
| Images stuck at `QUEUED` | Conversion worker (Step 7) is not running |
| `face model ready` never appears | WASM init takes ~8s on first run — wait for it |
| MinIO bucket not found | API auto-creates it on startup; check API logs |
| Pipeline worker can't connect to DB | Copy `.env` from `apps/api` (Step 2) |

---

## Load testing

```bash
# Step 1 — download 50 portrait fixtures (~10s, one-time)
npx tsx scripts/download-fixtures.ts

# Step 2 — run concurrent upload + pipeline end-to-end test
npx tsx scripts/load-test.ts
```

Sample output:
```
============================================================
SnapGate Load Test
API:     http://localhost:4000
Images:  50
============================================================

Uploading 50 images concurrently…
  50 succeeded, 0 failed
  Upload phase: 262ms (190.8 uploads/sec)

============================================================
Results
============================================================
  COMPLETE (full pipeline): 3
  REJECTED (validation)   : 47
  FAILED (pipeline error) : 0

  End-to-end latency
    median : 2.1s
    p95    : 4.1s
============================================================
```

> The high rejection rate is expected — `randomuser.me` thumbnails are ~128px and fail the SIZE rule. Use full-size selfies for a realistic acceptance rate.

---

## Validation thresholds (all tunable via `.env`)

| Variable | Default | Meaning |
|---|---|---|
| `MIN_FILE_SIZE_BYTES` | `10240` | Minimum file size (10 KB) |
| `MIN_IMAGE_WIDTH` | `100` | Minimum width in pixels |
| `MIN_IMAGE_HEIGHT` | `100` | Minimum height in pixels |
| `BLUR_THRESHOLD` | `80` | Variance-of-Laplacian; below = blurry |
| `SIMILARITY_HAMMING_THRESHOLD` | `8` | dHash Hamming distance; at/below = too similar |
| `FACE_MIN_AREA_RATIO` | `0.03` | Face box must fill ≥3% of image area |

### How blur detection works
`sharp` → greyscale → resize to max 512px → apply 3×3 Laplacian kernel → compute variance. Low variance = blur. Threshold of 80 rejects visibly blurry photos while accepting sharp ones.

### How similarity detection works
64-bit **dHash**: greyscale → resize 9×8 → compare adjacent pixels across each row → pack to hex. Compare **Hamming distance** against all `ACCEPTED` hashes. Threshold ≤ 8 bits catches near-duplicates and slight crops/resizes of the same photo.

### How face detection works
TinyFaceDetector (190 KB, weights vendored in `apps/api/models/`) via `@vladmandic/face-api` on a pure-WASM TensorFlow backend. Two rules derived from one detection pass:
- **FACE_COUNT**: 0 or >1 detections → rejected.
- **FACE_SIZE**: 1 detection but face box area / image area < 3% → rejected.

---

## API reference

Base: `http://localhost:4000/api/v1`

| Method | Path | Description |
|---|---|---|
| `POST` | `/images` | Upload image (multipart `file` field) → `202 { id, status }` |
| `GET` | `/images` | List images (`?status=ACCEPTED\|REJECTED\|...&page=1&limit=20`) |
| `GET` | `/images/:id` | Single image with full validation + pipeline detail |
| `GET` | `/images/:id/url` | Presigned S3 URL (`?variant=original\|converted`, 5 min expiry) |
| `GET` | `/images/:id/variants` | All 3 pipeline variants with presigned URLs |
| `DELETE` | `/images/:id` | Delete DB row + ALL S3 objects (original, converted, master, compressed, all variants) |
| `GET` | `/health` | `{ ok: true }` |

**`GET /images/:id/variants` response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "...",
      "imageId": "...",
      "variantType": "THUMBNAIL",
      "width": 150, "height": 150,
      "sizeBytes": 4490,
      "compressionRatio": 4.2,
      "format": "image/jpeg",
      "url": "https://...(presigned, 5min)...",
      "createdAt": "2026-06-21T..."
    },
    { "variantType": "WEB",  "width": 800, ... },
    { "variantType": "FULL", "width": ..., ... }
  ]
}
```

**Image `processingStatus` field** (on `GET /images/:id` and `GET /images`):

| Value | Meaning |
|---|---|
| `null` | Not yet queued for pipeline (pre-pipeline images) |
| `QUEUED` | Accepted, waiting for conversion worker |
| `CONVERTING` | Conversion worker is running |
| `COMPRESSING` | Compression worker is running |
| `GENERATING_VARIANTS` | Variants worker is running |
| `COMPLETE` | All 3 variants ready, pipeline done |
| `FAILED` | Worker hit an unrecoverable error (see `processingError`) |

**Response envelope:**
```json
// Success
{ "success": true, "data": { ... }, "pagination": { ... } }
// Error
{ "success": false, "error": { "code": "NOT_FOUND", "message": "..." } }
```

---

## Shared constants (`@snapgate/shared`)

All status strings are defined once in `packages/shared/src/constants/image-status.ts` and imported everywhere — no hardcoded strings in UI or worker code:

```ts
import { IMAGE_STATUS, PROCESSING_STATUS, VARIANT_TYPE } from '@snapgate/shared'

IMAGE_STATUS.ACCEPTED          // 'ACCEPTED'
PROCESSING_STATUS.COMPLETE     // 'COMPLETE'
VARIANT_TYPE.THUMBNAIL         // 'THUMBNAIL'
```

---

## Security

- Magic-byte validation on every upload (never trust client Content-Type)
- Multer memory-only storage (25 MB limit, 1 file max) — nothing untrusted touches disk
- UUID-only S3 keys — zero path traversal surface
- Private S3 bucket; all image serving via short-lived presigned URLs (300s)
- Zod schema validation on all query params and route params
- Graceful per-rule error isolation: a crashing analyser marks `NEEDS_REVIEW`, never crashes the worker
- Cascade delete removes ALL S3 objects (original + converted + master + compressed + all variants) atomically

---

## Production & scale roadmap

### Similarity at scale
**Now:** brute-force Hamming distance across all `ACCEPTED` hashes (O(n), fine for thousands).
**At 10M+ photos:** multi-index/band hashing or `pgvector` (Hamming metric) for indexed ANN search.

### Throughput
**Now:** 4 independent worker processes, each with auto-detected CPU concurrency.
**At scale:** N stateless worker containers per stage, all pointing at the same Redis queues. BullMQ distributes work automatically. Each job is already idempotent (`jobId = "<stage>-<imageId>"`).

### Storage / CDN
**Now:** MinIO on a single Docker volume. S3 key layout (`originals/`, `masters/`, `compressed/`, `variants/`) is CDN-ready.
**Production:** AWS S3 + CloudFront CDN for variants. S3 lifecycle to move originals to Glacier after pipeline completion.

### Real-time updates
**Now:** frontend polls every 1.5s and shows live pipeline stage labels.
**Production:** Socket.IO or SSE push from each worker on job completion.

### Quality models
**Now:** TinyFaceDetector (190 KB, vendored weights).
**Production:** AWS Rekognition behind the same `checkFace(buffer)` interface — zero changes outside `face-detect.ts`.

### Hardening
- Auth + per-user image namespaces in S3
- Virus scanning (ClamAV sidecar or S3 event → Lambda)
- Structured logging (pino + correlation IDs)
- Prometheus metrics on queue depth, processing latency, rejection rate per rule
- Audit trail table for compliance

**The rule interface, queue shape, DB schema, and S3 key layout are all designed so every production upgrade is additive — not a rewrite.**

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vite 5, React 18, TypeScript, Tailwind CSS 3 |
| Backend | Node 22, Express 4, TypeScript |
| ORM / DB | Prisma 5 + PostgreSQL 14 |
| Queue | BullMQ 5 + Redis 7 (4 queues, 4 workers) |
| Storage | MinIO (AWS SDK v3, S3-compatible) |
| Image processing | sharp 0.33 (conversion, compression, variant resizing) |
| HEIC conversion | heic-convert (pure WASM) |
| Face detection | @vladmandic/face-api + @tensorflow/tfjs-backend-wasm |
| Shared DB client | `@snapgate/db` (Prisma singleton, shared by all workers) |
| Shared types | `@snapgate/shared` (Zod schemas, TypeScript types, constants) |
| Monorepo | npm workspaces + Turborepo 2 |

---

## Conventions

**Kept from reference project:**
- npm workspaces + Turborepo, strict TypeScript, shared ESLint/Prettier
- `packages/shared` with Zod validators + canonical API response types
- Zod-validated `config/env.ts` per worker (fail-fast on startup)
- `AppError` hierarchy + global `errorHandler`
- `asyncHandler` + `validate()` middleware
- Controller → Service layering, `/api/v1` versioning

**Added for the pipeline extension:**
- `packages/db` — single Prisma schema + client shared across all 4 workers (prevents schema drift)
- All status strings centralised in `@snapgate/shared` constants (no hardcoded strings anywhere)
- `jobId`-based BullMQ deduplication for idempotent pipeline stages
- `processingStatus` state machine tracked in DB and surfaced in UI

**Deliberately dropped:**
- Repository layer — Prisma calls live directly in services
- Manual DI container — not worth the boilerplate for a showcase
- pino structured logging — `console.*` sufficient for demo; pino is the production swap
