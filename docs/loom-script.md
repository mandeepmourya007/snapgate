# Loom Recording Script — SnapGate (~15 min)

> **Goal:** Show Aragon reviewers that we understand their domain, can build production-grade
> systems quickly, and know how to scale what we built. Communication is graded.

---

## Pre-recording checklist

- [ ] `docker compose up -d` — all 3 containers healthy
- [ ] `npm run dev` (api) + `npm run worker` — worker log shows "face model ready"
- [ ] `npm run dev` (web) — http://localhost:5173 open in browser, empty state visible
- [ ] MinIO console open in another tab: http://localhost:9001 (user: snapgate_minio / snapgate_minio_dev)
- [ ] `samples/` folder open in Finder (or terminal)
- [ ] Clear any existing images: `curl -s http://localhost:4000/api/v1/images | jq '.data[].id' | xargs -I{} curl -X DELETE http://localhost:4000/api/v1/images/{}`
- [ ] README open in editor to reference the production & scale section

---

## Section 1 — Context & framing (2 min)

**Say:**
> "I'm going to walk you through SnapGate — a full-stack image quality gate I built for
> this challenge. Before I show the code, I want to frame it the way I thought about it:
> this isn't an arbitrary image upload app. You build AI headshots. Your pipeline takes
> a selfie in, runs a generative model, and produces a professional photo. If the input
> selfie is blurry, shows three people, or is a wide-angle shot where the face is 2% of
> the frame, your model either fails or generates garbage.
>
> So these 6 validation rules aren't just requirements — they're your actual ingestion
> quality gate. I built it with that in mind."

**Show:** the README intro and the 6 rules table.

---

## Section 2 — Architecture walkthrough (3 min)

**Show:** the architecture diagram in the README (or draw it).

**Talk through the flow:**
> "When a user uploads a photo, the API does three things immediately: magic-byte validates
> the buffer, streams the original to MinIO, creates a PENDING row in Postgres, and enqueues
> a BullMQ job. It returns 202 instantly — the user doesn't wait.
>
> A separate worker process picks up the job, converts HEIC to JPEG if needed, runs the
> 6 rules in order from cheapest to most expensive, and writes the final status back.
> The frontend polls every 1.5 seconds and the card transitions live."

**Call out the 3 deliberate tradeoffs:**

1. **Why a queue?**
   > "Bulk upload is your actual scale problem. If a user drops 50 selfies, or 10,000
   > users upload simultaneously, the queue is what keeps the API responsive. Workers
   > scale horizontally — just add more pointing at the same Redis queue."

2. **Why MinIO instead of real S3?**
   > "Same AWS SDK, same code. I swap one environment variable (`S3_ENDPOINT`) to point
   > at real S3. MinIO lets me demo cloud storage without burning setup time on IAM keys."

3. **Why polling instead of WebSockets?**
   > "Bulletproof on camera. 1.5s feels real-time. WebSockets is documented as the
   > production upgrade — the reference project I based this on already uses Socket.IO
   > for exactly this pattern."

---

## Section 3 — Live QA matrix (7 min)

Upload each sample and narrate what's happening:

### 3a. Happy path — clean portrait
- Upload `samples/portrait.jpg` (or `test_photo/portrait.jpg`)
- **Say:** "Watch the card — it shows Processing with a spinner, then transitions to Accepted."
- **Point out:** green border, ✅ badge, thumbnail loads from a presigned S3 URL (show the URL in DevTools Network tab if time permits), face count = 1, blur score shown.

### 3b. Duplicate — similarity rule
- Upload the same portrait again
- **Say:** "Same photo. The worker computes a 64-bit dHash and compares Hamming distance
  against all accepted hashes. Distance 0 — identical. Rejected."
- **Show:** SIMILARITY chip with distance value.

### 3c. Group photo
- Upload `test_photo/group.jpeg`
- **Say:** "7 faces detected. Headshot generators expect exactly one face. Rejected."
- **Show:** FACE_COUNT chip "Multiple faces detected (7 faces found)".

### 3d. Far-away photo
- Upload `test_photo/far.jpg`
- **Say:** "The person is too far from the camera. TinyFaceDetector can't detect a face
  below its confidence threshold — which is actually the correct rejection signal. If our
  own detector can't find a face, the headshot model won't either. 'No face detected'
  is equivalent to 'too far away'."
- **Show:** FACE_COUNT chip.

### 3e. Tiny / low-res image
- Upload `samples/tiny.png` (a tiny generated image)
- **Show:** SIZE chip with dimensions.

### 3f. Wrong format (client-side catch)
- Try dragging a `.txt` file onto the dropzone
- **Say:** "The client validates format before it even hits the API — catches it instantly
  with a toast error. The server also validates magic bytes, so a renamed `.txt.jpg` file
  gets caught server-side."
- Demonstrate by uploading a renamed text file — server returns `400 UNSUPPORTED_FORMAT`.

### 3g. HEIC conversion
- If a HEIC sample is available: upload it, show the "🔄 HEIC → JPEG converted" badge.
- **Say:** "sharp's prebuilts don't decode HEIC on Apple Silicon. I used `heic-convert`,
  a pure WASM library — no native compilation, works everywhere."

### 3h. Delete
- Delete one of the cards.
- **Say:** "Delete removes the DB row and both S3 objects — original and converted — in one call."

---

## Section 4 — Production & scale close (3 min)

**Show:** README "Production & scale roadmap" section.

**Key points to hit:**

> "What I shipped today is the real ingestion logic. The architecture is already shaped
> for production — every upgrade is additive, not a rewrite."

1. **Similarity at scale** — brute-force Hamming is O(n), fine for thousands. At 10M photos:
   multi-index band hashing or `pgvector` Hamming index. Mention it's documented in README.

2. **Throughput** — one worker process today. In production: N Docker containers all
   consuming from the same Redis queue. BullMQ handles distribution. Each job is idempotent
   (job id = image id), so retries are safe.

3. **Quality models** — TinyFaceDetector is pluggable. The `checkFace(buffer)` interface
   lets you swap in AWS Rekognition, a custom model, or any cloud vision API with zero
   changes to the orchestrator or the queue.

4. **Close:**
   > "The thing I'd want to work on next is the feedback loop — using accept/reject
   > decisions to tune the thresholds per use-case. A passport photo has different
   > requirements than a LinkedIn headshot. Making the thresholds per-tenant and
   > learning from your data is what turns this from a quality gate into a quality
   > intelligence layer."

---

## Timing guide

| Section | Target time |
|---|---|
| Framing | 2 min |
| Architecture | 3 min |
| Live QA (8 samples) | 7 min |
| Production & scale | 3 min |
| **Total** | **~15 min** |
