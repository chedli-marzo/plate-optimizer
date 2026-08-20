-- FT-120 · R1 — Universal Shape Support.
-- Extend DetectedEntityType so detection can attribute a part to an ELLIPSE or a (non-rational,
-- control-point) SPLINE, in addition to the existing LWPOLYLINE / POLYLINE / CIRCLE kinds.
-- Additive only: existing rows and the `sourceEntityHandle` ordering index are untouched.
-- (R2 adds the STITCHED value + the `sourceEntityHandles` provenance column.)

-- AlterEnum
ALTER TYPE "DetectedEntityType" ADD VALUE 'ELLIPSE';
ALTER TYPE "DetectedEntityType" ADD VALUE 'SPLINE';
