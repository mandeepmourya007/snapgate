# SnapGate — AI Photo Quality Gate

> A full-stack image ingestion pipeline that validates selfies before they enter an AI headshot generation system. Built as a take-home showcase for Aragon AI.

---

## What it does

Users upload JPEG / PNG / HEIC photos. Every image is immediately accepted into a queue, processed asynchronously by a validation worker, and sorted into **Accepted** or **Rejected** with human-readable reasons — the same quality gate that would sit in front of an AI headshot generator.

**6 validation rules** (run cheap → expensive):

| # | Rule | Rejection message example |
|---|---|---|
| 1 | **Too small** | `Image too small — 80×60px uploaded, minimum is 100×100px` |
| 2 | **Wrong format** | `Unsupported format — only JPEG, PNG, and HEIC are accepted` |
| 3 | **Blurry** | `Image is too blurry — sharpness score 42, minimum is 80` |
| 4 | **Too similar to existing** | `Too similar to an existing accepted image (similarity distance: 3)` |
| 5 | **Face too small** | `Face too small — fills ~2% of image, minimum is 3%` |
| 6 | **Multiple / no faces** | `Multiple faces detected (3 faces found)` / `No face detected in the image` |

---

## Architecture

```
Browser (Vite + React)
  │  POST /api/v1/images (multipart)
  │  GET  /api/v1/images (polls every 1.5s)
  ▼
Express API  ──────────────────────────────────┐
  │  magic-byte check (file-type)              │
  │  stream → MinIO (S3-compatible)            │
  │  insert PENDING row → Postgres             │
  │  enqueue job → BullMQ / Redis              │
  └──► 202 Accepted { id }                     │
                                               │
BullMQ Worker (separate process)               │
  │  fetch original buffer from MinIO          │
  │  HEIC → JPEG (heic-convert / pure WASM)    │
  │  run 6 rules (each isolated try/catch)     │
  │  update row → ACCEPTED / REJECTED          │
  └──► frontend polls and renders result       │
                                               │
Infrastructure (Docker)                        │
  postgres:14  redis:7  minio/minio ◄──────────┘
```

### Key architectural decisions

| Decision | Rationale |
|---|---|
| **BullMQ + Redis async queue** | Upload returns `202` instantly. Worker scales horizontally (just add more workers pointing at the same Redis queue). This mirrors the real bulk-upload pattern for AI headshot pipelines. |
| **MinIO (S3-compatible)** | Zero cloud account needed; real `@aws-sdk/client-s3` code — swap `S3_ENDPOINT` for production S3. Private bucket + presigned GET URLs (300s expiry) for secure serving. |
| **`heic-convert` (pure WASM)** | sharp's prebuilts don't decode HEIC on macOS arm64 (libheif LGPL licensing). `heic-convert` is pure JS/WASM, installs clean on Node 22 / Apple Silicon. |
| **`@vladmandic/face-api` + WASM tfjs** | `@tensorflow/tfjs-node` has no prebuilt for Node 22 and breaks node-gyp on arm64. The `face-api.node-wasm.js` entry uses `@tensorflow/tfjs-backend-wasm` — no native compilation, works everywhere. |
| **`file-type` magic-byte check** | Validates the actual buffer bytes, not the client-provided Content-Type or file extension. Defence-in-depth: checked at upload time AND again in the worker after HEIC conversion. |
| **Polling (1.5s) over WebSockets** | Bulletproof for demos; no risk of a dropped socket connection mid-recording. Documented as the production upgrade path. |
| **Adapted subset of travel project conventions** | Canonical `{ success, data, pagination }` / `{ success, error }` envelope, Zod-validated env (fail-fast), typed `AppError` hierarchy, `asyncHandler`, `validate()` middleware, controller→service layering, `/api/v1` versioning. Repository layer and DI container deliberately dropped — boilerplate competes with feature time in a 2h challenge. |

---

## Monorepo layout

```
snapgate/
  apps/
    api/          Express + Prisma + BullMQ worker
    web/          Vite + React + Tailwind
  packages/
    shared/       Zod schemas, TypeScript types, constants (shared by both apps)
  docker-compose.yml    postgres:14 · redis:7 · minio
  samples/              curated QA images (one per validation rule)
```

---

## Running locally

### Prerequisites
- Node.js v20+ (tested on v22.18.0)
- Docker Desktop running

---

### Step 1 — Install dependencies *(one time)*
```bash
# from the snapgate/ root
npm install
```

---

### Step 2 — Environment file *(one time)*
```bash
cd apps/api
cp .env.example .env
```

The `.env` is pre-filled with Docker defaults — **no changes needed** for local dev:

| Variable | Value | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgresql://snapgate:snapgate_dev@localhost:5433/snapgate` | Docker Postgres (port **5433** — avoids conflict with any local Postgres on 5432) |
| `REDIS_URL` | `redis://:redis_dev@localhost:6380` | Docker Redis (port **6380** — avoids conflict with local Redis on 6379) |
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

---

### Step 3 — Start infrastructure
```bash
# from snapgate/ root — starts Postgres, Redis, MinIO
docker compose up -d
```

First run pulls Docker images (~30s). Verify everything is healthy:
```bash
docker compose ps
# All three containers should show (healthy)
```

---

### Step 4 — Run DB migration *(one time)*
```bash
cd apps/api
npm run db:migrate
# Output: "Your database is now in sync with your schema."
```

---

### Step 5 — Start the API  *(Terminal 1)*
```bash
cd apps/api
npm run dev
# → API running on http://localhost:4000
# → MinIO bucket "snapgate-images" auto-created on first start
```

Verify:
```bash
curl http://localhost:4000/health
# {"ok":true}
```

---

### Step 6 — Start the validation worker  *(Terminal 2)*
```bash
cd apps/api
npm run worker
# Loads TinyFaceDetector model (~8s), then prints:
# [worker] face model ready
# [worker] snapgate validation worker running
```

> ⚠️ The worker **must be running** for images to be validated. Without it, uploads stay in `PENDING` status.

---

### Step 7 — Start the frontend  *(Terminal 3)*
```bash
cd apps/web
npm run dev
# → UI on http://localhost:5173
```

---

### ✅ All services running

| Service | URL |
|---|---|
| **Frontend UI** | http://localhost:5173 |
| **API** | http://localhost:4000 |
| **API Health** | http://localhost:4000/health |
| **MinIO Console** | http://localhost:9001 (user: `snapgate_minio` / pass: `snapgate_minio_dev`) |

---

### Stopping everything
```bash
# Stop Docker services
docker compose down

# Ctrl+C each of the 3 terminal processes
```

---

### Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` fails with native build error | Make sure `@tensorflow/tfjs-node` is **not** installed — the project uses pure-WASM tfjs deliberately |
| Port 5432 already in use | Expected — the project uses 5433 for Postgres to avoid this |
| Port 6379 already in use | Expected — the project uses 6380 for Redis to avoid this |
| Images stuck at `PENDING` | The worker (Step 6) is not running |
| `face model ready` never appears | Worker is loading; WASM init takes ~8s on first run |
| MinIO bucket not found | API auto-creates it on startup; check API logs for errors |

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
`sharp` → greyscale → resize to max 512px (normalises across resolutions) → apply 3×3 Laplacian kernel `[0,1,0; 1,-4,1; 0,1,0]` → compute variance. Low variance = uniform pixel values = blur. Threshold of 80 rejects visibly blurry photos while accepting sharp ones.

### How similarity detection works
64-bit **dHash**: greyscale → resize 9×8 → compare adjacent pixels across each row → pack to hex. Compare **Hamming distance** (XOR popcount) against all `ACCEPTED` hashes. Threshold ≤ 8 bits catches near-duplicates and slight crops/resizes of the same photo. Identical images score distance 0.

### How face detection works
TinyFaceDetector (190 KB, weights vendored in `apps/api/models/`) via `@vladmandic/face-api` on a pure-WASM TensorFlow backend. Input: sharp RGB raw pixels → `tf.tensor3d`. Score threshold 0.3 (lower = more sensitive, catches distant faces). Two rules derived from one detection pass:
- **FACE_COUNT**: 0 detections → rejected ("no face" also means "too far away for headshot use"); >1 → rejected.
- **FACE_SIZE**: 1 detection but face box area / image area < 3% → rejected.

---

## API reference

Base: `http://localhost:4000/api/v1`

| Method | Path | Description |
|---|---|---|
| `POST` | `/images` | Upload image (multipart `file` field) → `202 { id, status }` |
| `GET` | `/images` | List images (`?status=ACCEPTED\|REJECTED\|...&page=1&limit=20`) |
| `GET` | `/images/:id` | Single image with full validation detail |
| `GET` | `/images/:id/url` | Presigned S3 URL (`?variant=original\|converted`, 5 min expiry) |
| `DELETE` | `/images/:id` | Delete row + S3 objects |
| `GET` | `/health` | `{ ok: true }` |

**Response envelope:**
```json
// Success
{ "success": true, "data": { ... }, "pagination": { ... } }
// Error
{ "success": false, "error": { "code": "NOT_FOUND", "message": "..." } }
```

---

## Security

- Magic-byte validation on every upload (never trust client Content-Type)
- Multer memory-only storage (25 MB limit, 1 file max) — nothing untrusted touches disk
- UUID-only S3 keys (`originals/<uuid>.jpg`) — zero path traversal surface
- Private S3 bucket; all image serving via short-lived presigned URLs
- Zod schema validation on all query params and route params
- Graceful per-rule error isolation (D5): a crashing analyser marks `NEEDS_REVIEW`, never crashes the worker

---

## Production & scale roadmap

This small project is the visible tip of a production system. Here is what an Aragon-scale deployment looks like and how the current architecture maps to it:

### Similarity at scale
**Now:** brute-force Hamming distance across all `ACCEPTED` hashes (O(n), fine for thousands).
**At 10M+ photos:** multi-index/band hashing — split the 64-bit dHash into 4×16-bit bands with B-tree indexes. Any two hashes within Hamming distance 8 share ≥1 band → query only rows with a matching band, then compute full distance on the candidate set. Alternatively: store hashes as `bit(64)` in Postgres and use the `pgvector` extension (Hamming metric) for indexed ANN search.

### Throughput
**Now:** single BullMQ worker process, concurrency 2.
**At scale:** N stateless worker containers all pointing at the same Redis queue. BullMQ handles work distribution automatically. Add `concurrency` + rate-limiting per worker. Dead-letter queue + Slack alert on repeated failures. Each job is already idempotent (job id = image id).

### Storage / CDN
**Now:** MinIO on a single Docker volume.
**Production:** AWS S3 + CloudFront CDN for thumbnails. S3 lifecycle policies to move old originals to Glacier. Server-side encryption (SSE-S3 or SSE-KMS).

### Real-time updates
**Now:** frontend polls every 1.5s.
**Production:** Socket.IO or SSE push from the worker on job completion (the `travel` reference project already uses Socket.IO for this pattern).

### Quality models
**Now:** TinyFaceDetector (fast, 190 KB, good for common cases).
**Production:** plug in AWS Rekognition behind the same rule interface (`checkFace(buffer)`). Zero code changes outside `face-detect.ts`. Enables per-tenant confidence thresholds, landmark detection, expression analysis, and an ML feedback loop on accept/reject decisions.

### Hardening
- Auth + per-user image namespaces in S3
- Virus scanning (ClamAV sidecar or S3 event → Lambda)
- Structured logging (pino + correlation IDs, as in the `travel` reference)
- Prometheus metrics on queue depth, processing latency, rejection rate per rule
- Audit trail table (immutable, append-only) for compliance

**The rule interface, the queue shape, and the DB schema are already designed so every one of these is an additive change — not a rewrite.**

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vite 5, React 18, TypeScript, Tailwind CSS 3 |
| Backend | Node 22, Express 4, TypeScript |
| ORM | Prisma 5 + PostgreSQL 14 |
| Queue | BullMQ 5 + Redis 7 |
| Storage | MinIO (AWS SDK v3, S3-compatible) |
| Face detection | @vladmandic/face-api + @tensorflow/tfjs-backend-wasm |
| Image processing | sharp 0.33 |
| HEIC conversion | heic-convert (pure WASM) |
| Shared types | Zod 3 |
| Monorepo | npm workspaces + Turborepo 2 |

---

## Conventions from reference project (`travel`)

Adapted from a production monorepo. What we kept and why:

**Kept:**
- npm workspaces + Turborepo, strict TypeScript, shared ESLint/Prettier
- `packages/shared` with Zod validators + canonical API response types
- Zod-validated `config/env.ts` (fail-fast on startup)
- `AppError` hierarchy + global `errorHandler` → never leaks internals
- `asyncHandler` + `validate()` middleware
- Controller → Service layering, `/api/v1` versioning, kebab-case naming

**Deliberately dropped (with rationale):**
- Repository layer — adds a layer of indirection; Prisma calls live directly in services for a 2h challenge
- Manual DI container (`dependencies.ts`) — valuable for testability at scale, not worth the boilerplate here
- Soft-delete Prisma `$extends` — images are truly deleted, no audit requirement
- pino structured logging — `console.warn/error` is sufficient for a demo; pino is the production swap
- Rate-limiting tiers — not needed without auth

**Swapped:**
- `travel`'s in-process `setInterval` crons → BullMQ + Redis worker (more appropriate for bulk image processing)
