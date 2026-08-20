/**
 * The pure contract between {@link NestingService} (R3) and a {@link NestingStrategy} (FT-060 · R2). All
 * value objects are immutable (`readonly`): the service assembles a {@link NestingInput}, the strategy
 * returns a fresh {@link NestingPlan}, and neither mutates the other. No Prisma, no I/O — geometry only.
 * See docs/features/06-nesting-engine/06-nesting-engine.md § Packing Strategy.
 */
import type { NestingParametersValues } from "@/modules/nesting/constants/default-nesting-parameters"
import type { OrderingName } from "@/modules/nesting/constants/nesting-algorithm"
import type { BoundingBox, Polygon } from "@/shared/utils/geometry"

/** One confirmed part to nest — its bbox (what FAST packs), polygon (metrics + snapshot), and quantity. */
export interface NestingInputPart {
  readonly partId: string
  readonly boundingBox: BoundingBox // mm — what the rectangle packer places
  readonly polygon: Polygon // mm, part-local — carried for true-area metrics + the snapshot (bbox packing ignores it)
  readonly quantity: number // ≥ 1; the packer expands to this many placements
}

/**
 * The immutable input to any strategy — everything the packer needs, nothing it doesn't. `sheet` is the
 * **usable** rectangle (the service has already inset it by `edgeMargin`); the packer emits placements in
 * full sheet space by offsetting back by `parameters.edgeMargin`.
 */
export interface NestingInput {
  readonly parts: readonly NestingInputPart[]
  readonly parameters: NestingParametersValues // sheet size, kerf, spacing, margin, rotationMode
  readonly sheet: { readonly width: number; readonly height: number } // usable size (mm), edgeMargin already removed
  readonly algorithmVersion: string // pins the packer; echoed into RunSnapshot
}

/**
 * One placed part. A **ref** — geometry is looked up in `RunSnapshot.parts` by `partId`, never duplicated
 * here (the parent's scaling decision). `x`/`y` are the sheet-space position of the placed part's
 * **bounding-box minimum corner**; `rotation` is applied by the packer (FAST: `0` or `90` only). The
 * renderer (FT-070) resolves the polygon and applies `x`/`y`/`rotation` — no baked-in transform.
 */
export interface Placement {
  readonly partId: string
  readonly x: number // mm — sheet space (includes the edgeMargin offset)
  readonly y: number // mm
  readonly rotation: number // degrees — FAST: 0 | 90
}

/** One produced sheet — an ordered set of placements. `index` is 0-based and stable. */
export interface PlannedSheet {
  readonly index: number
  readonly placements: readonly Placement[]
}

/**
 * A strategy's output — **placement only**. Metrics are a separate pure step ({@link computeMetrics}), so
 * the strategy stays geometry-focused; the service composes the persisted job from both. `ordering` is the
 * part-ordering the plan was produced under — with multi-start (FT-150) the packer picks the winner, so the
 * service records *this* (not a constant) in `RunSnapshot.ordering`.
 */
export interface NestingPlan {
  readonly sheets: readonly PlannedSheet[]
  readonly ordering: OrderingName
}

/**
 * The Strategy-pattern seam (arch §3). `pack` is **pure**: a total function of its input with no I/O, no
 * Prisma, no clock, no RNG. `RectanglePackingStrategy` (FAST) is the MVP impl; `PolygonNestingStrategy`
 * (ACCURATE / NFP) and a future AI packer are additive behind this same interface.
 */
export interface NestingStrategy {
  pack(input: NestingInput): NestingPlan
}
