# Feature 5 — Frontend UI

## Goal
A polished Vite + React + Tailwind UI that lets users upload images, shows real-time
processing feedback, and sorts results into Accepted / Rejected sections with
human-readable rejection reason chips.

---

## Layout

```
┌─────────────────────────────────────────────┐
│  SnapGate            [logo + tagline]        │
├─────────────────────────────────────────────┤
│  ┌───────────────────────────────────────┐  │
│  │   Drag & drop or click to upload      │  │
│  │   JPEG · PNG · HEIC   max 25 MB       │  │
│  └───────────────────────────────────────┘  │
├──────────────────┬──────────────────────────┤
│  ✅ Accepted (n) │  ❌ Rejected (n)         │
│  ┌────┐ ┌────┐  │  ┌────┐ ┌────┐           │
│  │img │ │img │  │  │img │ │img │           │
│  └────┘ └────┘  │  [reason chip(s)]        │
└──────────────────┴──────────────────────────┘
```

Processing images float between sections as a "Processing…" spinner card until
the status becomes terminal, then animate into the correct section.

---

## Components

| Component | Purpose |
|---|---|
| `Dropzone` | Drag-drop + file picker. Client-side format check (HEIC/PNG/JPEG only) + preview before upload. Triggers `useUpload`. |
| `ImageCard` | Thumbnail + status badge + rejection reason chips. Three visual states: processing (spinner), accepted (green border), rejected (red border). |
| `StatusBadge` | Coloured pill: Processing / Accepted / Rejected / Needs Review |
| `ReasonChip` | Small chip per rejection rule with an icon and the human-readable message |
| `AcceptedSection` | Grid of ACCEPTED image cards |
| `RejectedSection` | Grid of REJECTED image cards with reason chips |
| `ProcessingSection` | Row of in-flight cards (PENDING / PROCESSING) |

---

## Hooks

### `useUpload`
- Validates format client-side (extension + MIME sniff via `file.type`)
- Creates an object URL preview immediately
- POSTs to `/api/v1/images` (multipart)
- Returns `{ upload, uploading, error }`

### `useImages`
- Polls `GET /api/v1/images?limit=100` every 1.5 s
- Returns `{ images, loading, error }`
- Splits into `accepted`, `rejected`, `processing` arrays

---

## API client (`api/client.ts`)
- Single Axios instance (travel pattern): `baseURL=/api`, `X-Request-Id` header
- Typed request/response using `@snapgate/shared` types
- Error normalised to `ApiError` shape

---

## UX details (D7)
- Drag-over → border glow + "Drop to upload" overlay
- File rejected client-side → inline error toast (wrong format / too many files)
- Card transitions: CSS `animate-slide-up` when a new card appears
- Processing card: pulsing spinner + grey border
- Accepted card: green border + ✅ badge + thumbnail from presigned URL
- Rejected card: red border + ❌ badge + reason chips (icon + short message)
- Rule icon map: SIZE → 📐, FORMAT → 🗂, BLUR → 🌀, SIMILARITY → 🔁, FACE_SIZE → 👤, FACE_COUNT → 👥, ANALYSIS_ERROR → ⚠️
- Empty state: illustration + "Upload your first image"
- Responsive: 1-col mobile, 2-col tablet, 3-col desktop grid

---

## Files to create

```
apps/web/src/
  main.tsx
  App.tsx
  index.css                       # Tailwind directives
  api/
    client.ts                     # Axios instance
    images.ts                     # typed API calls
  hooks/
    use-upload.ts
    use-images.ts
  lib/
    client-validate.ts            # format pre-check before upload
  components/
    Dropzone.tsx
    ImageCard.tsx
    StatusBadge.tsx
    ReasonChip.tsx
    ProcessingSection.tsx
    AcceptedSection.tsx
    RejectedSection.tsx
```

---

## Test plan

1. Open http://localhost:5173 — empty state renders correctly.
2. Drag-drop a valid portrait JPEG → card appears as Processing → transitions to Accepted.
3. Drag-drop a duplicate → card transitions to Rejected with SIMILARITY chip.
4. Try uploading a `.txt` file → client-side error toast (never hits the API).
5. Upload a tiny image → Rejected with SIZE chip.
6. All rejection reason messages are human-readable with rule icon.
7. Presigned thumbnail loads in both Accepted and Rejected cards.
8. Page auto-refreshes the list without manual reload (polling visible on status change).
