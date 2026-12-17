-- Weight of the consumed sheets (raw stock) — a physical result of a nest, and the basis for PER_KG cost
-- (which prices the stock bought, not the lighter finished parts). Nullable like the other job metrics
-- (populated on DONE, null on FAILED). Existing rows stay null; a re-nest populates it.
ALTER TABLE "NestingJob" ADD COLUMN "stockWeight" DOUBLE PRECISION;
