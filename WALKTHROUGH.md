# SnapGate — Technical Walkthrough

---

## Architecture Decisions

### Why 4 separate worker processes instead of one?

Each stage (validation, conversion, compression, variants) is a different type of work — some are CPU-bound (face detection, sharp), some are I/O-bound (S3). Separating them means:
- **Scale independently** — if compression is the bottleneck, run 3 compression workers, not 3 of everything
- **Fail independently** — a crash in variants doesn't take down validation
- **Retry independently** — BullMQ retries only the failed stage, not the whole pipeline

### Why BullMQ + Redis instead of a database queue?
- Atomic job pickup — no polling the DB, no double-processing under concurrent workers
- Built-in retry with exponential backoff (3 attempts, 2s → 4s → 8s)
- `jobId` deduplication — re-enqueuing the same stage is a no-op

### Why `@snapgate/db` shared package?
Single Prisma schema + generated client shared by all 4 workers. If the schema changes, all workers recompile against the same types. No schema drift between services.

### Why MinIO instead of real S3?
Identical AWS SDK code — swap `S3_ENDPOINT` env var for the real S3 URL in production. Zero code changes. Private bucket + presigned URLs (5 min TTL) for all image serving.

### Why polling instead of WebSockets?
Simple, reliable, zero dropped connections during a demo. The upgrade path is straightforward: emit a Socket.IO event from each worker on job completion.

---

## End-to-End Demo Flow

```
1. User uploads photo (JPEG/PNG/HEIC)
        ↓
2. API magic-byte checks format → streams to S3 → inserts PENDING row → 202 response
        ↓
3. Validation worker (async):
   • HEIC → JPEG conversion (if needed)
   • 6 rules: SIZE → FORMAT → BLUR → SIMILARITY → FACE_SIZE → FACE_COUNT
   • REJECTED → done  |  ACCEPTED → processingStatus=QUEUED
        ↓
4. Conversion worker:  status=CONVERTING  (1.5s visible)
   • Strip EXIF, sRGB normalise, q92 master JPEG → S3 masters/<id>.jpg
        ↓
5. Compression worker: status=COMPRESSING  (1.5s visible)
   • mozjpeg q85 → S3 compressed/<id>.jpg
   • Records compressionRatio
        ↓
6. Variants worker:    status=GENERATING_VARIANTS  (1.5s visible)
   • THUMBNAIL 150×150, WEB ≤800px, FULL original-res
   • Upserts ImageVariant rows → status=COMPLETE
        ↓
7. UI polls every 500ms → shows live stage labels → green "Variants ready" badge
   Click card → VariantsModal shows all 3 variants with dimensions, size, presigned URL
```

**What you see in the UI per stage:**

| Badge | Stage | Duration |
|---|---|---|
| ⚪ Queued… | After validation passes | < 1s |
| ⚪ Converting… | Conversion worker running | ~1.5s |
| ⚪ Compressing… | Compression worker running | ~1.5s |
| ⚪ Generating variants… | Variants worker running | ~1.5s |
| 🟢 Variants ready | Pipeline complete | — |

---

## Load Test

```bash
# Download 20 AI portrait fixtures (1024×1024, single face, sharp)
npx tsx scripts/download-fixtures.ts

# Run concurrent load test
npx tsx scripts/load-test.ts
```

**Sample output:**
```
============================================================
SnapGate Load Test  —  API: http://localhost:4000  —  Images: 20
============================================================

Uploading 20 images concurrently…
  20 succeeded, 0 failed
  Upload phase: 359ms  (139 uploads/sec)

Results
============================================================
  COMPLETE (full pipeline): 18
  REJECTED (validation)   : 2
  FAILED (pipeline error) : 0

  End-to-end latency
    median : 4.0s    ← includes 1.5s × 3 demo delays
    p95    : 6.1s
    min    : 2.0s
    max    : 8.1s
============================================================
```

**How it scales:** Each of the 3 pipeline workers runs at `WORKER_CONCURRENCY = CPUs - 1`. To scale horizontally — just run more copies pointing at the same Redis. BullMQ distributes work automatically. No code changes needed.

---

## Failure Scenario + Reprocess

### Simulating a pipeline failure

```bash
# Stop the compression worker mid-run
Ctrl+C on the compression terminal

# Upload an image — it will get stuck at COMPRESSING status
# After 3 retry attempts (2s → 4s → 8s), BullMQ marks it failed
# DB updates to: processingStatus=FAILED, processingError="<reason>"
# UI card shows: ⚠ Processing failed
```

### Reprocessing / Recovery

```bash
# Restart the compression worker
cd apps/compression && npm run worker

# Re-enqueue the stuck image manually (idempotent — jobId prevents duplicates)
curl -X POST http://localhost:4000/api/v1/images/<id>/reprocess
```

> **Idempotency guarantee:** Each worker checks its skip condition at job start:
> - Conversion skips if `processingStatus` is already `COMPRESSING`, `GENERATING_VARIANTS`, or `COMPLETE`
> - Compression skips if already `GENERATING_VARIANTS` or `COMPLETE`
> - Variants uses `upsert` on `@@unique([imageId, variantType])` — running twice overwrites, never duplicates

---

## Honest Tradeoffs

| Decision | What we chose | What we gave up |
|---|---|---|
| **Polling (500ms)** | Simple, reliable | Extra API calls; WebSockets would be more efficient at scale |
| **STAGE_DELAY_MS=1500** | Visible demo UX | Adds ~4.5s to pipeline; set to 0 in production |
| **Brute-force dHash similarity** | Simple, correct for small datasets | O(n) per upload; needs band-hashing or pgvector at 1M+ images |
| **TinyFaceDetector** | No native build, works on ARM64 | Less accurate than AWS Rekognition; misses edge cases |
| **No auth** | Fast to build | Not production-ready; needs per-user S3 namespacing |
| **No repository layer** | Less boilerplate | Harder to unit-test services in isolation |
| **Single Postgres** | Simple ops | Add read replicas + connection pooling (PgBouncer) at scale |
| **`console.*` logging** | Works for demo | Needs pino + correlation IDs for production observability |

---

## Running Everything

```bash
# 1. Infrastructure
docker compose up -d

# 2. DB migration (one time)
cd apps/api && npm run db:migrate

# 3. API
cd apps/api && npm run dev

# 4. Validation worker
cd apps/api && npm run worker

# 5–7. Pipeline workers (3 separate terminals)
cd apps/conversion  && npm run worker
cd apps/compression && npm run worker
cd apps/variants    && npm run worker

# 8. Frontend
cd apps/web && npm run dev
# → http://localhost:5173
```
