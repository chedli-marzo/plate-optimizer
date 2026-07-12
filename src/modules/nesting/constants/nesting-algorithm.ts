/**
 * The packer/version identifiers for a nesting run (FT-060 · R2). Single source of truth — the service
 * (R3) echoes these into `RunSnapshot` so a persisted job stays explainable/reproducible after the engine
 * changes. `ALGORITHM_VERSION` pins the exact FAST packer: **bump it whenever the packing OUTPUT changes**
 * (a new heuristic, a bug fix that moves parts), so old jobs keep `"fast-v1"` while new jobs record the new
 * version — `mode: "FAST"` alone never identifies the packer. `SNAPSHOT_VERSION` gates the `Json` contract
 * (snapshot + placement shapes) so future fields slot in behind a version bump, no migration.
 */
export const ALGORITHM_VERSION = "fast-v1" as const
export const SNAPSHOT_VERSION = 1 as const
export const SNAPSHOT_ORDERING = "bboxAreaDesc" as const
