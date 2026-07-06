-- Pin DetectedPart.sourceEntityHandle to the "C" (byte-order) collation so ordering by the DXF handle
-- is deterministic and locale-independent (FT-040 · R4). The persisted read (listByFile) is the single
-- source of truth for detected-part order; "C" makes `ORDER BY "sourceEntityHandle"` byte-ordered,
-- matching the pure detector's UTF-16 code-unit sort for the ASCII hex handles DXF uses.
-- Prisma has no collation attribute, so this is a raw-SQL migration (no schema drift — Prisma does not
-- model collation). Rewrites the table + rebuilds the (uploadedFileId, sourceEntityHandle) index.
ALTER TABLE "DetectedPart" ALTER COLUMN "sourceEntityHandle" TYPE TEXT COLLATE "C";
