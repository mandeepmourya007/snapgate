# Feature 3 — Upload API

## Goal
Expose a REST API under `/api/v1/images` that accepts image uploads, streams them to
MinIO, persists metadata in Postgres, and enqueues an async validation job. Returns
`202 Accepted` immediately — the caller polls for the final status.

---

## Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/images` | none | Upload image (multipart `file` field) |
| `GET` | `/api/v1/images` | none | List images with optional `?status=` filter + pagination |
| `GET` | `/api/v1/images/:id` | none | Single image status + rejection reasons |
| `GET` | `/api/v1/images/:id/url` | none | Presigned S3 GET URL (`?variant=original\|converted`) |
| `DELETE` | `/api/v1/images/:id` | none | Delete DB row + S3 objects |
| `GET` | `/health` | none | Liveness check |

---

## Upload flow (`POST /api/v1/images`)

```
Client                Express              MinIO         Postgres       Redis/BullMQ
  │── multipart ──────▶│                   │              │              │
  │                    │─ file-type ───────│              │              │
  │                    │  magic-byte check │              │              │
  │                    │  (reject if not   │              │              │
  │                    │   jpg/png/heic)   │              │              │
  │                    │── PutObject ─────▶│              │              │
  │                    │── INSERT ────────────────────────▶              │
  │                    │── enqueue ───────────────────────────────────────▶
  │◀── 202 { id } ─────│
```

- Multer `memoryStorage`, `limits.fileSize = 25 MB`, `limits.files = 1`
- Magic-byte check via `file-type` (not client Content-Type / extension)
- S3 key: `originals/<uuid>.<ext>` (UUID generated server-side — no client path traversal)
- Original filename stored as display string only, never used for storage
- Image status set to `PENDING` on creation; worker sets `PROCESSING` when job starts

---

## Response shapes (canonical from `@snapgate/shared`)

**Success list:**
```json
{ "success": true, "data": [...], "pagination": { "page": 1, "limit": 20, "total": 5, "totalPages": 1 } }
```

**Success single / upload:**
```json
{ "success": true, "data": { "id": "...", "status": "PENDING", ... } }
```

**Error:**
```json
{ "success": false, "error": { "code": "UNSUPPORTED_FORMAT", "message": "Only JPEG, PNG, and HEIC images are accepted" } }
```

---

## Security measures

- Magic-byte validation (file-type) — client Content-Type is ignored
- Multer `memoryStorage` — buffer never hits disk
- `limits.fileSize: 25_000_000` + `limits.files: 1` — DoS mitigation
- UUID-only S3 keys — no path traversal possible
- Presigned URLs — bucket is private, no direct public access
- UUID validation on `:id` param via Zod schema

---

## Middleware stack

```
helmet → cors → express.json → multer (upload route only) → validate() → asyncHandler(controller)
```

`validate(schema, 'body'|'query'|'params')` — parses and replaces `req[property]` with
the Zod-parsed value, throws `ValidationError` on failure.

`asyncHandler(fn)` — wraps async route handlers, forwards rejections to `next(err)`.

Global `errorHandler` (mounted last) — maps `AppError`/`ZodError` to the canonical error
envelope; never leaks stack traces in production.

---

## Files to create

```
src/
  index.ts                          # HTTP server bootstrap + graceful shutdown
  server.ts                         # Express app factory
  errors/app-error.ts               # AppError hierarchy
  middleware/
    async-handler.ts
    validate.ts
    error-handler.ts
    upload.ts                       # multer memoryStorage config
  routes/images.routes.ts
  controllers/images.controller.ts
  services/image.service.ts         # upload, list, getById, getPresignedUrl, deleteImage
```

---

## Test plan

Manual tests with `curl` after `npm run dev` in `apps/api`:

1. **Happy path** — upload a valid JPEG → `202`, poll GET `/id` → `PENDING` (worker not
   wired yet), confirm row in DB, confirm object in MinIO.
2. **Wrong format** — upload a `.txt` file → `400 UNSUPPORTED_FORMAT`.
3. **Oversized** — attempt > 25 MB → `400` multer size error.
4. **List** — `GET /api/v1/images` → paginated list with the uploaded image.
5. **Get by ID** — `GET /api/v1/images/:id` → full image object.
6. **Presigned URL** — `GET /api/v1/images/:id/url` → signed URL that returns the image.
7. **Delete** — `DELETE /api/v1/images/:id` → 204, row gone from DB, object gone from MinIO.
8. **Invalid ID** — `GET /api/v1/images/not-a-uuid` → `400` validation error.
9. **Not found** — `GET /api/v1/images/00000000-0000-0000-0000-000000000000` → `404`.
