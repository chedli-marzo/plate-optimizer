-- Cost is now a derived value (Phase 2), computed at read time from the immutable physical result
-- (sheets/weight) + the project's current pricing. It is no longer stored on the nesting job, so the
-- column is dropped. No data loss: cost is fully recomputable from the retained metrics + pricing.
ALTER TABLE "NestingJob" DROP COLUMN "estimatedCost";
