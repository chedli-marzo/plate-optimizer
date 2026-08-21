/**
 * The packer/version identifiers for a nesting run (FT-060 · R2). Single source of truth — the service
 * (R3) echoes these into `RunSnapshot` so a persisted job stays explainable/reproducible after the engine
 * changes. `ALGORITHM_VERSION` pins the exact FAST packer: **bump it whenever the packing OUTPUT changes**
 * (a new heuristic, a bug fix that moves parts), so old jobs keep `"fast-v1"` while new jobs record the new
 * version — `mode: "FAST"` alone never identifies the packer. `SNAPSHOT_VERSION` gates the `Json` contract
 * (snapshot + placement shapes) so future fields slot in behind a version bump, no migration.
 */
// fast-v2 (FT-150): multi-start — the packer nests under every ordering in `ORDERINGS` and keeps the
// fewest-sheets plan, so the packing OUTPUT can change vs the single-ordering fast-v1. Old jobs keep
// "fast-v1" and stay reproducible; new jobs record "fast-v2" + the winning `ordering`.
export const ALGORITHM_VERSION = "fast-v2" as const
// accurate-v1 (FT-170): the ACCURATE true-shape packer (`polygonNestingStrategy`) — deterministic raster
// bottom-left at a fixed grid pitch + rotation set. A SEPARATE version namespace from FAST: an ACCURATE
// job records this, a FAST job still records ALGORITHM_VERSION. Changing the raster resolution or rotation
// step is an output change ⇒ bump to accurate-v2. The mode's strategy+version pair is wired in the DI root.
export const ACCURATE_ALGORITHM_VERSION = "accurate-v1" as const
// v2 (FT-130): SnapshotPart carries the part's material + thickness, so the part-driven weight metric is
// reproducible from the snapshot alone.
// v3 (FT-160): the snapshot records the winning stock `format` + all `candidates`, and `parameters`
// carries the winning format's sheet dims. ALGORITHM_VERSION is deliberately NOT bumped — the pure packer
// is byte-identical; multi-format is service-level orchestration fully captured by these snapshot fields.
export const SNAPSHOT_VERSION = 3 as const

/**
 * The fixed set of part-ordering rules multi-start packs under (FT-150), and the type of the winning
 * ordering recorded in `RunSnapshot.ordering`. Lives here (next to the version constants, not in the
 * strategy layer) so the domain snapshot can type its field without importing the strategy. The concrete
 * comparators + priority order live in `strategy/ordering.ts`.
 */
export type OrderingName = "bboxAreaDesc" | "heightDesc" | "widthDesc" | "perimeterDesc"

/** The default/no-pack ordering (priority-0) — stamped on a FAILED (PART_TOO_LARGE) job that never packed. */
export const SNAPSHOT_ORDERING: OrderingName = "bboxAreaDesc"
