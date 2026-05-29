# Snapgate — QA Sample Images

One image per validation rule for the graded Loom walkthrough.

| File | Expected result | Rule triggered |
|---|---|---|
| `tiny.jpg` | REJECTED | Rule 1 — image too small (< 10KB or < 100×100px) |
| `fake.jpg` | REJECTED | Rule 2 — wrong format (actually a .txt renamed .jpg) |
| `dup-a.jpg` | ACCEPTED | baseline for similarity test |
| `dup-b.jpg` | REJECTED | Rule 3 — too similar to dup-a |
| `blurry.jpg` | REJECTED | Rule 4 — low variance-of-Laplacian |
| `tiny-face.jpg` | REJECTED | Rule 5 — face fills < 3% of image area |
| `group.jpg` | REJECTED | Rule 6 — multiple faces detected |
| `clean.heic` | ACCEPTED | Happy path — HEIC converted to JPEG, single face |

Add your own photos here. None are committed to git (listed in .gitignore).
