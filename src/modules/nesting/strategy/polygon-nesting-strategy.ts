/**
 * ACCURATE-mode packer (true-shape / NFP nesting) — **deferred stub** (FT-060 · R2). Present so the
 * {@link NestingStrategy} seam and the R3 DI shape are real, but never selected in the MVP (`mode: FAST`).
 * Calling `pack` throws — this path is intentionally not implemented (parent § Out of Scope). When
 * ACCURATE lands it replaces this body behind the same interface, no caller change.
 */
import type { NestingPlan, NestingStrategy } from "@/modules/nesting/domain/nesting-plan"

// A param-less function still satisfies NestingStrategy.pack — the input is intentionally unused in the stub.
const pack = (): NestingPlan => {
  throw new Error(
    "PolygonNestingStrategy (ACCURATE / true-shape nesting) is not implemented — deferred beyond the FT-060 MVP",
  )
}

export const polygonNestingStrategy: NestingStrategy = { pack }
