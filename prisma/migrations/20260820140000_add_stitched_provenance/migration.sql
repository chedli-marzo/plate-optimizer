-- FT-120 · R2 — Loop assembly (stitching loose LINE/ARC segments into rings).
-- 1. New DetectedEntityType value STITCHED — the source-entity kind of an assembled ring.
-- 2. New sourceEntityHandles provenance column — every DXF handle a part was assembled from
--    ([sourceEntityHandle] for single-entity parts; the full segment list for STITCHED parts).
--    Additive with a default so existing rows backfill to an empty array; ordering index untouched.

-- AlterEnum
ALTER TYPE "DetectedEntityType" ADD VALUE 'STITCHED';

-- AlterTable
ALTER TABLE "DetectedPart" ADD COLUMN "sourceEntityHandles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
