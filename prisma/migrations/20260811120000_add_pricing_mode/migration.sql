-- CreateEnum
CREATE TYPE "PricingMode" AS ENUM ('PER_SHEET', 'PER_KG');

-- AlterTable
-- `pricingMode` is NOT NULL but the app constant (DEFAULT_NESTING_PARAMETERS) is the single
-- source of config defaults — no persistent DB @default. Add the column WITH a default so
-- existing rows backfill to PER_SHEET (preserving current per-sheet behavior), then DROP the
-- default so future inserts must supply the value explicitly (the upsert always writes a full
-- validated set).
ALTER TABLE "NestingParameters" ADD COLUMN "pricingMode" "PricingMode" NOT NULL DEFAULT 'PER_SHEET';
ALTER TABLE "NestingParameters" ALTER COLUMN "pricingMode" DROP DEFAULT;

-- `pricePerKg` mirrors `pricePerSheet` (optional, nullable).
ALTER TABLE "NestingParameters" ADD COLUMN "pricePerKg" DOUBLE PRECISION;
