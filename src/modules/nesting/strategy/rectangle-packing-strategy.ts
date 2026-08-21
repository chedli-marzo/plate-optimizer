/**
 * FAST-mode packer (FT-060 · R2) — pure bounding-box nesting via a **skyline bottom-left** heuristic
 * behind the {@link NestingStrategy} seam (a MaxRects or shelf packer could swap in with no caller
 * change). Places each part's bbox (inflated by a `kerf + minSpacing` gutter) into the lowest-then-
 * leftmost free position; overflow opens a new sheet. Honors `rotationMode` (0/90 swap) and `edgeMargin`
 * (the caller insets `input.sheet`; placements are offset back into full sheet space).
 *
 * PURE + TOTAL + DETERMINISTIC: no Prisma, no DI, no env, no clock, no RNG. Same input + same
 * `algorithmVersion` ⇒ byte-identical plan. It does NOT raise domain errors — `PART_TOO_LARGE` is the
 * service's guard (R3), which pre-checks each part against the usable sheet before calling `pack`. The
 * only throw here is a defensive precondition guard (a caller bug), never an expected outcome.
 *
 * See docs/features/06-nesting-engine/06-nesting-engine.md § Packing Strategy.
 */
import type {
  NestingInput,
  NestingPlan,
  NestingStrategy,
  Placement,
  PlannedSheet,
} from "@/modules/nesting/domain/nesting-plan"

import { ORDERINGS, orderBy, type OrderedItem, type OrderingName } from "./ordering"

/** The concrete ordering rule objects in `ORDERINGS` (their element type, kept internal). */
type OrderingRule = (typeof ORDERINGS)[number]

const EPS = 1e-6

/** A skyline segment: the free surface has height `y` across `[x, x + width)`. */
interface SkylineNode {
  x: number
  y: number
  width: number
}

interface WorkingSheet {
  skyline: SkylineNode[]
  placements: Placement[]
}

interface Orientation {
  readonly w: number
  readonly h: number
  readonly rotation: number
}

interface Spot {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly rotation: number
}

/** Lowest-then-leftmost position where a `fw × fh` footprint fits, or `null` if it does not fit. */
const findSpot = (
  skyline: readonly SkylineNode[],
  fw: number,
  fh: number,
  usableW: number,
  usableH: number,
): { x: number; y: number } | null => {
  if (fw > usableW + EPS || fh > usableH + EPS) return null
  let best: { x: number; y: number } | null = null
  for (let i = 0; i < skyline.length; i++) {
    const x = skyline[i]!.x
    if (x + fw > usableW + EPS) continue
    // Highest skyline point over the span [x, x + fw): the footprint rests on top of it.
    let y = 0
    let remaining = fw
    let j = i
    let spans = true
    while (remaining > EPS) {
      if (j >= skyline.length) {
        spans = false
        break
      }
      if (skyline[j]!.y > y) y = skyline[j]!.y
      remaining -= skyline[j]!.width
      j++
    }
    if (!spans) continue
    if (y + fh > usableH + EPS) continue
    if (best === null || y < best.y - EPS || (Math.abs(y - best.y) <= EPS && x < best.x - EPS)) {
      best = { x, y }
    }
  }
  return best
}

/** Raise the skyline to `top` across `[x, x + width)`, preserving heights outside it; merge equal runs. */
const raiseSkyline = (
  skyline: readonly SkylineNode[],
  x: number,
  width: number,
  top: number,
): SkylineNode[] => {
  const end = x + width
  const next: SkylineNode[] = []
  for (const node of skyline) {
    const nodeEnd = node.x + node.width
    if (nodeEnd <= x + EPS || node.x >= end - EPS) {
      next.push({ ...node })
      continue
    }
    if (node.x < x - EPS) next.push({ x: node.x, y: node.y, width: x - node.x })
    if (nodeEnd > end + EPS) next.push({ x: end, y: node.y, width: nodeEnd - end })
  }
  next.push({ x, y: top, width })
  next.sort((a, b) => a.x - b.x)
  const merged: SkylineNode[] = []
  for (const node of next) {
    const last = merged[merged.length - 1]
    if (last && Math.abs(last.y - node.y) <= EPS) last.width += node.width
    else merged.push({ ...node })
  }
  return merged
}

/** Best spot for an item on one sheet across its allowed orientations (rotation 0 preferred on ties). */
const bestSpotOnSheet = (
  skyline: readonly SkylineNode[],
  orientations: readonly Orientation[],
  gap: number,
  usableW: number,
  usableH: number,
): Spot | null => {
  let best: Spot | null = null
  for (const o of orientations) {
    const spot = findSpot(skyline, o.w + gap, o.h + gap, usableW, usableH)
    if (!spot) continue
    const candidate: Spot = { x: spot.x, y: spot.y, w: o.w, h: o.h, rotation: o.rotation }
    if (
      best === null ||
      candidate.y < best.y - EPS ||
      (Math.abs(candidate.y - best.y) <= EPS && candidate.x < best.x - EPS) ||
      (Math.abs(candidate.y - best.y) <= EPS &&
        Math.abs(candidate.x - best.x) <= EPS &&
        candidate.rotation < best.rotation)
    ) {
      best = candidate
    }
  }
  return best
}

const orientationsFor = (item: OrderedItem, allowSwap: boolean): Orientation[] => {
  const w = item.boundingBox.maxX - item.boundingBox.minX
  const h = item.boundingBox.maxY - item.boundingBox.minY
  const base: Orientation = { w, h, rotation: 0 }
  // A 90° swap only helps when the sides differ; skip it for squares (keeps rotation 0, avoids noise).
  if (!allowSwap || Math.abs(w - h) <= EPS) return [base]
  return [base, { w: h, h: w, rotation: 90 }]
}

/** Pack a **pre-ordered** list of items with the skyline heuristic — the ordering-agnostic core loop. */
const packItems = (input: NestingInput, items: readonly OrderedItem[]): PlannedSheet[] => {
  const { parameters, sheet } = input
  const usableW = sheet.width
  const usableH = sheet.height
  const gap = Math.max(0, parameters.kerf) + Math.max(0, parameters.minSpacing)
  const margin = parameters.edgeMargin
  const allowSwap = parameters.rotationMode !== "NONE"

  const sheets: WorkingSheet[] = []
  const openSheet = (): WorkingSheet => {
    const created: WorkingSheet = { skyline: [{ x: 0, y: 0, width: usableW }], placements: [] }
    sheets.push(created)
    return created
  }

  const applyPlacement = (target: WorkingSheet, item: OrderedItem, spot: Spot): void => {
    target.skyline = raiseSkyline(target.skyline, spot.x, spot.w + gap, spot.y + spot.h + gap)
    target.placements.push({
      partId: item.partId,
      x: spot.x + margin,
      y: spot.y + margin,
      rotation: spot.rotation,
    })
  }

  for (const item of items) {
    const orientations = orientationsFor(item, allowSwap)
    let placed = false
    // First-fit across existing sheets (earliest sheet with room wins) — better utilization than
    // next-fit, still deterministic.
    for (const candidate of sheets) {
      const spot = bestSpotOnSheet(candidate.skyline, orientations, gap, usableW, usableH)
      if (spot) {
        applyPlacement(candidate, item, spot)
        placed = true
        break
      }
    }
    if (placed) continue

    const fresh = openSheet()
    const spot = bestSpotOnSheet(fresh.skyline, orientations, gap, usableW, usableH)
    if (!spot) {
      // Precondition violated: the part does not fit an EMPTY usable sheet in any allowed orientation.
      // The service (R3) must reject this with PART_TOO_LARGE before packing — reaching here is a bug.
      throw new Error(
        `RectanglePackingStrategy precondition violated: part "${item.partId}" exceeds the usable sheet; ` +
          `the caller must reject it with PART_TOO_LARGE before packing`,
      )
    }
    applyPlacement(fresh, item, spot)
  }

  return sheets.map((s, index) => ({ index, placements: s.placements }))
}

/** Produce the plan for one ordering rule (its `name` rides on the plan for the snapshot). */
const planForOrdering = (input: NestingInput, rule: OrderingRule): NestingPlan => ({
  sheets: packItems(input, orderBy(input.parts, rule)),
  ordering: rule.name,
})

/** Pack under a single named ordering — exposed for the benchmark + tests (single-start comparison). */
export const packOrdered = (input: NestingInput, ordering: OrderingName): NestingPlan =>
  planForOrdering(
    input,
    ORDERINGS.find((o) => o.name === ordering)!,
  )

/**
 * Multi-start (FT-150): pack under **every** ordering in `ORDERINGS` (exactly `ORDERINGS.length` packs —
 * the bounded ~4× work multiplier) and keep the plan with the **fewest sheets**. Ties are broken by
 * ordering priority — the first (lowest-index) rule wins, since we only replace `best` on a strict
 * improvement. In a single sheet format fewest sheets ⇒ highest utilization, so sheet count is the whole
 * objective (no utilization tie-break needed). Deterministic: no clock, no RNG.
 */
const pack = (input: NestingInput): NestingPlan => {
  let best: NestingPlan | null = null
  for (const rule of ORDERINGS) {
    const candidate = planForOrdering(input, rule)
    if (best === null || candidate.sheets.length < best.sheets.length) best = candidate
  }
  return best! // ORDERINGS is non-empty, so best is always assigned.
}

/** The MVP FAST strategy — a stateless, pure implementation of {@link NestingStrategy}. */
export const rectanglePackingStrategy: NestingStrategy = { pack }
