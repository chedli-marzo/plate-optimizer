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

/**
 * The stock format a run was nested on (FT-160). For a stock-library win, `sheetStockId` is the chosen
 * row; for the project-params fallback it is `null` with a generic `label`. The dims are also mirrored
 * into {@link RunSnapshot.parameters} (so the viewer/report draw the right sheet); this record adds the
 * price + id for cost + audit.
 */
export interface ChosenFormat {
  readonly sheetStockId: string | null // null = project-params fallback (no matching library format)
  readonly label: string
  readonly width: number // mm
  readonly height: number // mm
  readonly pricePerSheet: number | null // snapshotted winning price (null = not priced / fallback pricing)
}

/** One format the engine considered, with its score — feeds the comparison view + the audit trail. */
export interface FormatCandidate {
  readonly sheetStockId: string | null
  readonly label: string
  readonly width: number
  readonly height: number
  readonly sheets: number
  readonly utilization: number // 0–1
  readonly cost: number | null // PER_SHEET material cost under this format (null = unpriced)
}

export interface RunSnapshot {
  readonly version: 3 // the Json contract version (governs snapshot + placement shapes)
  readonly algorithmVersion: string // e.g. "fast-v2" — pins the exact packer
  readonly strategy: "FAST" | "ACCURATE" // which NestingStrategy ran (FT-170 added ACCURATE true-shape)
  readonly generatedAt: string // ISO — stamped by the SERVICE (clock lives in R3, never the pure layer)
  readonly parameters: NestingParametersValues // the run's EFFECTIVE parameters — sheet dims are the WINNING format's (FT-160)
  readonly ordering: OrderingName // the winning part-ordering rule (multi-start picks it, FT-150)
  readonly format: ChosenFormat | null // the winning stock format (FT-160); null on a FAILED/no-pack job
  readonly candidates: readonly FormatCandidate[] // every format considered + its score (FT-160); [] on FAILED
  readonly parts: readonly SnapshotPart[] // geometry stored ONCE per confirmed part — NOT per placement
}
