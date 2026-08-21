/**
 * The structured, versioned snapshot stored in `NestingJob.snapshot` (FT-060 · R1's `Json` column, typed
 * here). Not a bare params copy — a self-describing record of **everything that determined this layout**
 * (parameters + strategy + `algorithmVersion` + ordering + the part geometry **once**), so an old job
 * stays explainable and renderable after the engine changes. The service (R3) assembles it; the repo (R3)
 * re-types the `Json` column to this shape on read. See the parent § `RunSnapshot`.
 */
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"
import type { OrderingName } from "@/modules/nesting/constants/nesting-algorithm"
import type { BoundingBox, Polygon } from "@/shared/utils/geometry"

/** A confirmed part's geometry, snapshotted ONCE per job — placements reference it by `partId`. */
export interface SnapshotPart {
  readonly partId: string // ConfirmedPart id — Placement.partId points here
  readonly polygon: Polygon // mm, part-local (FT-040 contract)
  readonly boundingBox: BoundingBox // mm
  readonly quantity: number // how many placements this part expands to
  readonly rotation: number // the part's own confirmed rotation (FT-040), degrees
  readonly material: string // the part's stock material (FT-130) — explains the run's stock consistency
  readonly thickness: number // mm — the part's stock thickness (FT-130); the weight metric's input
}

export interface RunSnapshot {
  readonly version: 2 // the Json contract version (governs snapshot + placement shapes)
  readonly algorithmVersion: string // e.g. "fast-v1" — pins the exact packer
  readonly strategy: "FAST" // which NestingStrategy ran (ACCURATE / AI later)
  readonly generatedAt: string // ISO — stamped by the SERVICE (clock lives in R3, never the pure layer)
  readonly parameters: NestingParametersValues // the FT-050 parameters, copied at run time
  readonly ordering: OrderingName // the winning part-ordering rule (multi-start picks it, FT-150)
  readonly parts: readonly SnapshotPart[] // geometry stored ONCE per confirmed part — NOT per placement
}
