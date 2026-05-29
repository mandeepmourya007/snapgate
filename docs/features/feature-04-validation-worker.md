# Feature 4 — Validation Worker

## Goal
A BullMQ worker that consumes jobs from the `image-validation` queue, runs 6 validation
rules against each image, and sets the image status to `ACCEPTED`, `REJECTED`, or
`NEEDS_REVIEW` with human-readable rejection reasons.

---

## Architecture

```
Redis Queue (BullMQ)
    │
    ▼
ValidationWorker
    │── set status → PROCESSING
    │── fetch original buffer from MinIO
    │── if HEIC → heic-convert → JPEG buffer, upload converted key
    │
    │── Rule pipeline (cheap → expensive, short-circuits on first rejection):
    │   1. SIZE       — file size + image dimensions (sharp metadata)
    │   2. FORMAT     — magic-byte re-check (defence-in-depth)
    │   3. BLUR       — variance-of-Laplacian on greyscale raw pixels
    │   4. SIMILARITY — 64-bit dHash Hamming distance vs all ACCEPTED hashes
    │   5. FACE_SIZE  — TinyFaceDetector: face box area / image area
    │   6. FACE_COUNT — TinyFaceDetector: 0 or >1 faces
    │
    │── compute & store phash, faceCount, blurScore, width, height
    │── set status → ACCEPTED (no reasons) or REJECTED
    │
    └── graceful degradation: each rule in try/catch
        → analyzer failure = NEEDS_REVIEW reason, never a crash
```

---

## Rule details

### Rule 1 — SIZE
- `sizeBytes < MIN_FILE_SIZE_BYTES` (default 10 KB)
- `width < MIN_IMAGE_WIDTH` OR `height < MIN_IMAGE_HEIGHT` (default 100 px)
- Rejection message: `"Image too small — 80×60px uploaded, minimum is 100×100px"`

### Rule 2 — FORMAT (defence-in-depth)
- Re-run `file-type` on the decoded buffer
- Reject if not jpeg/png/heic/heif
- Upload endpoint already gate-checks, but the worker re-validates after HEIC conversion

### Rule 3 — BLUR (variance of Laplacian)
- `sharp` → greyscale → resize to max 512px (normalises score across resolutions) → raw pixels
- Apply 3×3 Laplacian kernel `[0,1,0; 1,-4,1; 0,1,0]` over interior pixels
- Compute variance of convolution output
- Reject if `variance < BLUR_THRESHOLD` (default 80)
- Rejection message: `"Image is too blurry — sharpness score 42, minimum is 80"`

### Rule 4 — SIMILARITY (dHash)
- `sharp` → greyscale → resize 9×8 → raw pixels
- For each row: compare adjacent pixels (9 cols → 8 bits), pack 8 rows → 64-bit hash
- Store as 16-char hex string
- Compare Hamming distance against all `ACCEPTED` image hashes
- Reject if `minDistance <= SIMILARITY_HAMMING_THRESHOLD` (default 8)
- Rejection message: `"Too similar to an existing accepted image (similarity distance: 3)"`

### Rule 5 & 6 — FACE (TinyFaceDetector)
- Load `@vladmandic/face-api` with pure-JS `@tensorflow/tfjs` backend
- Vendor model weights from `apps/api/models/`
- Feed `tf.tensor3d` built from `sharp` raw RGB pixels
- **Rule 5 FACE_SIZE**: `(box.width × box.height) / (imgW × imgH) < FACE_MIN_AREA_RATIO` (default 3%)
  - Rejection message: `"Face too small — fills 2% of image, minimum is 3%"`
- **Rule 6 FACE_COUNT**: `detections.length !== 1`
  - 0 faces: `"No face detected in the image"`
  - >1 faces: `"Multiple faces detected (3 faces found)"`

---

## Thresholds (all in `.env`, documented in README)

| Variable | Default | Tunable |
|---|---|---|
| `MIN_FILE_SIZE_BYTES` | 10240 | yes |
| `MIN_IMAGE_WIDTH` | 100 | yes |
| `MIN_IMAGE_HEIGHT` | 100 | yes |
| `BLUR_THRESHOLD` | 80 | yes |
| `SIMILARITY_HAMMING_THRESHOLD` | 8 | yes |
| `FACE_MIN_AREA_RATIO` | 0.03 | yes |

---

## Files to create

```
src/
  validation/
    index.ts                    # orchestrator: runs rules, collects reasons
    rules/
      size.ts
      format.ts
      blur.ts
      similarity.ts
      face.ts                   # handles both FACE_SIZE + FACE_COUNT rules
    helpers/
      dhash.ts                  # dHash + Hamming distance
      laplacian.ts              # variance-of-Laplacian blur score
      face-detect.ts            # tfjs + face-api initialisation + detect()
      heic.ts                   # HEIC → JPEG buffer conversion
  worker/
    validation.worker.ts        # BullMQ Worker, bootstraps everything
```

---

## Graceful degradation (D5)

Each rule runs inside a `try/catch`. If a rule throws (e.g. the face model fails on a
corrupt tensor), it pushes a `ANALYSIS_ERROR` reason and continues. The job always
terminates with a final status — it never crashes the worker process.

BullMQ job id = `imageId` (set at enqueue time) → idempotent retry.
On retry the worker re-fetches from MinIO and re-processes cleanly.

---

## Face-api setup notes (D4 — de-risk detail)

- **NO `@tensorflow/tfjs-node`** — pure-JS backend only (Node 22 / arm64 safe)
- Model weights vendored locally in `apps/api/models/` (no runtime network fetch)
- Model is loaded once at worker startup and reused across jobs (expensive to load)
- Input: `tf.tensor3d(rgbBuffer, [height, width, 3], 'int32')` — int32 not float32
  to avoid normalisation issues with `face-api` expecting 0–255 range

---

## Test plan

After starting the worker alongside the API:

1. **Upload a clear face JPEG** (from `samples/`) → status transitions:
   `PENDING → PROCESSING → ACCEPTED` within ~5s. Check `faceCount=1`,
   `blurScore > 80`, `phash` populated.

2. **Upload tiny image** (< 100px) → `REJECTED`, reason `SIZE`.

3. **Upload blurry image** → `REJECTED`, reason `BLUR` with score shown.

4. **Upload group photo** → `REJECTED`, reason `FACE_COUNT` "Multiple faces".

5. **Upload photo where face is distant** → `REJECTED`, reason `FACE_SIZE`.

6. **Upload duplicate** of an already-accepted photo → `REJECTED`, reason `SIMILARITY`
   with Hamming distance shown.

7. **Graceful degradation** — force an error by uploading a 1×1 white PNG (no face) →
   `REJECTED` with `FACE_COUNT` "No face detected" — worker does not crash.

8. **Worker restart** — kill and restart worker → re-queued jobs (BullMQ retries)
   complete correctly.
