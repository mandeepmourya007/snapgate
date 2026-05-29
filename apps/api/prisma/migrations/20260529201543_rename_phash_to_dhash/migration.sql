-- Rename phash column to dhash for naming accuracy (code implements dHash, not pHash)
ALTER TABLE "Image" RENAME COLUMN "phash" TO "dhash";
