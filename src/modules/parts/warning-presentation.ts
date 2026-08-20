import type { ParseWarning } from "./domain/parsed-drawing"
import type { PartsKey } from "./parts-key"

/**
 * Presentation for a transient {@link ParseWarning} (FT-040 · R6) — the per-entity diagnostics the
 * parse response carries (never persisted). Maps each `code` to a `parts.warning.*` label the
 * `FileReviewPanel` renders in its dismissible warnings list, optionally alongside the warning's
 * `entityType`/`handle` (via `parts.warning.detail`).
 *
 * `satisfies Record<ParseWarning["code"], …>` keeps it total over the warning union.
 */
export const warningPresentation = {
  UNSUPPORTED_ENTITY: { key: "parts.warning.unsupportedEntity" },
  OPEN_LOOP: { key: "parts.warning.openLoop" },
  DEGENERATE: { key: "parts.warning.degenerate" },
  SPLINE_UNSUPPORTED: { key: "parts.warning.splineUnsupported" },
  AMBIGUOUS_JUNCTION: { key: "parts.warning.ambiguousJunction" },
  INNER_LOOP_UNSUPPORTED: { key: "parts.warning.innerLoopUnsupported" },
  TOO_COMPLEX: { key: "parts.warning.tooComplex" },
} satisfies Record<ParseWarning["code"], { key: PartsKey }>
