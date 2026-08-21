/**
 * ACCURATE-mode packer (FT-170) — **true-shape (polygon) nesting** behind the same {@link NestingStrategy}
 * seam as FAST. Where FAST packs bounding boxes, this places each part by its **actual outline** on a
 * raster grid, so concave and circular parts interlock and waste far less material.
 *
 * Approach — **deterministic raster bottom-left**:
 *   1. Rasterize each part's polygon, at every allowed rotation (`rotationMode`), onto a fixed
 *      {@link RASTER_RESOLUTION_MM} grid (cell-center sampling via scanline fill).
 *   2. Place items bottom-left-first (lowest row, then lowest column) with a bitmap collision test; the
 *      test mask is dilated by the `kerf + minSpacing` gutter so pairwise clearance is honored, while
 *      occupancy is marked with the plain mask.
 *   3. Multi-start over every ordering in `ORDERINGS` (FT-150), keep the fewest-sheets plan.
 *
 * Rotations: `NONE` → 0°, `STEP_90` → 0/90/180/270, `FREE` → 24 discrete {@link FREE_ROTATION_STEP_DEG}
 * steps. The emitted `Placement` obeys the same contract as FAST — `x`/`y` is the **rotated bounding-box
 * min corner** in full sheet space (`edgeMargin` added back), `rotation` in degrees — so the FT-070 viewer
 * and FT-080 report render it through the existing `transformPlacement`, no downstream change.
 *
 * PURE + TOTAL + DETERMINISTIC: no Prisma, no DI, no env, no clock, no RNG — integer grid + fixed scan
 * order + fixed rotation set ⇒ byte-identical plan for the same input. Like FAST it does NOT raise domain
 * errors: `PART_TOO_LARGE` is the service's pre-check; the only throw is a defensive precondition guard
 * (a part that does not fit an empty usable sheet — a caller bug). The grid, rotation set and resolution
 * ARE the algorithm identity — changing any of them means a new `ALGORITHM_VERSION` (`accurate-v1`).
 */
import type {
  NestingInput,
  NestingInputPart,
  NestingPlan,
  NestingStrategy,
  Placement,
  PlannedSheet,
} from "@/modules/nesting/domain/nesting-plan"
import { boundsOf, rotatePolygon, type Polygon } from "@/shared/utils/geometry"

import type { NestingParametersValues } from "../constants/default-nesting-parameters"
import { ORDERINGS, orderBy, type OrderedItem, type OrderingName } from "./ordering"

/** Grid pitch (mm/cell) — the accuracy↔cost knob that pins `accurate-v1`. Finer ⇒ tighter but slower. */
export const RASTER_RESOLUTION_MM = 4
/** `FREE` rotation granularity (degrees) — 24 orientations (0, 15, …, 345). Part of the `accurate-v1` id. */
export const FREE_ROTATION_STEP_DEG = 15

const EPS = 1e-6

type RotationMode = NestingParametersValues["rotationMode"]

/** The allowed rotation angles (degrees, CCW) for a mode — always includes 0 so every part can be placed. */
const anglesFor = (mode: RotationMode): readonly number[] => {
  if (mode === "NONE") return [0]
  if (mode === "STEP_90") return [0, 90, 180, 270]
  const steps: number[] = []
  for (let a = 0; a < 360; a += FREE_ROTATION_STEP_DEG) steps.push(a)
  return steps
}

/**
 * A part rasterized at one rotation. `plain*` are the filled cells (occupancy); `test*` are those cells
 * dilated by the clearance gutter (collision). Both are indexed from the mask's own (0,0) = the rotated
 * polygon's bounding-box min corner, so a grid anchor `(ax, ay)` maps to sheet mm `(ax·res, ay·res)`.
 */
interface RasterMask {
  readonly rotation: number
  readonly wCells: number
  readonly hCells: number
  readonly plainDx: Int32Array
  readonly plainDy: Int32Array
  readonly testDx: Int32Array
  readonly testDy: Int32Array
}

/** Rasterize `polygon` rotated by `rotation` at pitch `res`; `dilateR` grows the collision mask (cells). */
const rasterizeMask = (
  polygon: Polygon,
  rotation: number,
  res: number,
  dilateR: number,
): RasterMask => {
  const rotated = rotatePolygon(polygon, rotation)
  const box = boundsOf(rotated)
  const wCells = Math.max(1, Math.ceil((box.maxX - box.minX) / res - EPS))
  const hCells = Math.max(1, Math.ceil((box.maxY - box.minY) / res - EPS))

  const filled = new Uint8Array(wCells * hCells)
  const n = rotated.length
  // Scanline x-crossings of the polygon at height `y` (half-open y-rule avoids double-counting vertices).
  const crossingsAt = (y: number): number[] => {
    const xs: number[] = []
    for (let i = 0; i < n; i++) {
      const a = rotated[i]!
      const b = rotated[(i + 1) % n]!
      if ((a.y <= y && y < b.y) || (b.y <= y && y < a.y)) {
        xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x))
      }
    }
    return xs.sort((p, q) => p - q)
  }
  for (let cy = 0; cy < hCells; cy++) {
    // CONSERVATIVE rasterization: a cell is filled if the polygon overlaps it at all (superset of the true
    // shape), so two non-colliding placements can never overlap. Sample the row's y-extremes + centre and
    // round the x-spans OUTWARD to whole cells. (Exact for convex parts — triangles/rects/discs; a deeply
    // concave mid-row bulge could be under-covered, acceptable for accurate-v1.)
    const lo = box.minY + cy * res
    const hi = box.minY + (cy + 1) * res
    for (const y of [lo + EPS, (lo + hi) / 2, hi - EPS]) {
      const xs = crossingsAt(y)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        let cxStart = Math.floor((xs[k]! - box.minX) / res)
        let cxEnd = Math.ceil((xs[k + 1]! - box.minX) / res) - 1
        if (cxStart < 0) cxStart = 0
        if (cxEnd > wCells - 1) cxEnd = wCells - 1
        for (let cx = cxStart; cx <= cxEnd; cx++) filled[cy * wCells + cx] = 1
      }
    }
  }

  // A sliver thinner than one cell rasterizes to nothing — pin its centre cell so it still occupies space.
  let anyFilled = false
  for (let i = 0; i < filled.length; i++) {
    if (filled[i]) {
      anyFilled = true
      break
    }
  }
  if (!anyFilled) filled[Math.floor(hCells / 2) * wCells + Math.floor(wCells / 2)] = 1

  const plainDx: number[] = []
  const plainDy: number[] = []
  for (let cy = 0; cy < hCells; cy++) {
    for (let cx = 0; cx < wCells; cx++) {
      if (filled[cy * wCells + cx]) {
        plainDx.push(cx)
        plainDy.push(cy)
      }
    }
  }

  // Chebyshev dilation by `dilateR` cells → pairwise clearance ≥ dilateR·res ≥ gap.
  const testDx: number[] = []
  const testDy: number[] = []
  if (dilateR <= 0) {
    testDx.push(...plainDx)
    testDy.push(...plainDy)
  } else {
    const stride = wCells + 2 * dilateR
    const seen = new Set<number>()
    for (let p = 0; p < plainDx.length; p++) {
      for (let ddy = -dilateR; ddy <= dilateR; ddy++) {
        for (let ddx = -dilateR; ddx <= dilateR; ddx++) {
          const dx = plainDx[p]! + ddx
          const dy = plainDy[p]! + ddy
          const encoded = (dy + dilateR) * stride + (dx + dilateR)
          if (seen.has(encoded)) continue
          seen.add(encoded)
          testDx.push(dx)
          testDy.push(dy)
        }
      }
    }
  }

  return {
    rotation,
    wCells,
    hCells,
    plainDx: Int32Array.from(plainDx),
    plainDy: Int32Array.from(plainDy),
    testDx: Int32Array.from(testDx),
    testDy: Int32Array.from(testDy),
  }
}

interface WorkingSheet {
  readonly occ: Uint8Array
  readonly placements: Placement[]
}

interface Fit {
  readonly ax: number
  readonly ay: number
  readonly mask: RasterMask
}

/** Does `mask` collide with occupancy at anchor `(ax, ay)`? Out-of-grid dilation cells are free. */
const collides = (
  occ: Uint8Array,
  cols: number,
  rows: number,
  ax: number,
  ay: number,
  mask: RasterMask,
): boolean => {
  const { testDx, testDy } = mask
  for (let i = 0; i < testDx.length; i++) {
    const cx = ax + testDx[i]!
    const cy = ay + testDy[i]!
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue
    if (occ[cy * cols + cx]) return true
  }
  return false
}

/**
 * Bottom-left fit for one sheet across all orientations: each mask's own lowest-row-then-lowest-column
 * spot, then the best across masks by (row, column, rotation). `null` if nothing fits.
 */
const fitOnSheet = (
  occ: Uint8Array,
  cols: number,
  rows: number,
  masks: readonly RasterMask[],
): Fit | null => {
  let best: Fit | null = null
  for (const mask of masks) {
    if (mask.wCells > cols || mask.hCells > rows) continue
    let found: Fit | null = null
    for (let ay = 0; ay <= rows - mask.hCells && found === null; ay++) {
      for (let ax = 0; ax <= cols - mask.wCells; ax++) {
        if (!collides(occ, cols, rows, ax, ay, mask)) {
          found = { ax, ay, mask }
          break
        }
      }
    }
    if (found === null) continue
    if (
      best === null ||
      found.ay < best.ay ||
      (found.ay === best.ay && found.ax < best.ax) ||
      (found.ay === best.ay && found.ax === best.ax && found.mask.rotation < best.mask.rotation)
    ) {
      best = found
    }
  }
  return best
}

/** Pack pre-ordered items with the raster bottom-left heuristic (first-fit across existing sheets). */
const packItems = (
  items: readonly OrderedItem[],
  masksByPart: ReadonlyMap<string, readonly RasterMask[]>,
  cols: number,
  rows: number,
  marginMm: number,
): PlannedSheet[] => {
  const sheets: WorkingSheet[] = []
  const res = RASTER_RESOLUTION_MM

  const apply = (sheet: WorkingSheet, item: OrderedItem, fit: Fit): void => {
    const { plainDx, plainDy } = fit.mask
    for (let i = 0; i < plainDx.length; i++) {
      sheet.occ[(fit.ay + plainDy[i]!) * cols + (fit.ax + plainDx[i]!)] = 1
    }
    sheet.placements.push({
      partId: item.partId,
      x: fit.ax * res + marginMm,
      y: fit.ay * res + marginMm,
      rotation: fit.mask.rotation,
    })
  }

  for (const item of items) {
    const masks = masksByPart.get(item.partId)!
    let placed = false
    for (const sheet of sheets) {
      const fit = fitOnSheet(sheet.occ, cols, rows, masks)
      if (fit) {
        apply(sheet, item, fit)
        placed = true
        break
      }
    }
    if (placed) continue

    const fresh: WorkingSheet = { occ: new Uint8Array(cols * rows), placements: [] }
    sheets.push(fresh)
    const fit = fitOnSheet(fresh.occ, cols, rows, masks)
    if (!fit) {
      // The part does not fit an EMPTY usable sheet in any orientation — the service must have rejected
      // it with PART_TOO_LARGE before packing. Reaching here is a caller bug, not an expected outcome.
      throw new Error(
        `PolygonNestingStrategy precondition violated: part "${item.partId}" exceeds the usable sheet; ` +
          `the caller must reject it with PART_TOO_LARGE before packing`,
      )
    }
    apply(fresh, item, fit)
  }

  return sheets.map((s, index) => ({ index, placements: s.placements }))
}

/** Build every part's oriented masks once (shared across orderings — masks depend only on parts+params). */
const buildMasks = (
  parts: readonly NestingInputPart[],
  angles: readonly number[],
  dilateR: number,
): Map<string, RasterMask[]> => {
  const byPart = new Map<string, RasterMask[]>()
  for (const part of parts) {
    if (byPart.has(part.partId)) continue
    byPart.set(
      part.partId,
      angles.map((a) => rasterizeMask(part.polygon, a, RASTER_RESOLUTION_MM, dilateR)),
    )
  }
  return byPart
}

/** Grid + mask context shared by every ordering in one `pack` call. */
const contextFor = (input: NestingInput) => {
  const { parameters, sheet } = input
  const gap = Math.max(0, parameters.kerf) + Math.max(0, parameters.minSpacing)
  const dilateR = Math.ceil(gap / RASTER_RESOLUTION_MM - EPS)
  const cols = Math.max(1, Math.ceil(sheet.width / RASTER_RESOLUTION_MM - EPS))
  const rows = Math.max(1, Math.ceil(sheet.height / RASTER_RESOLUTION_MM - EPS))
  const masks = buildMasks(input.parts, anglesFor(parameters.rotationMode), dilateR)
  return { cols, rows, masks, marginMm: parameters.edgeMargin }
}

/** Produce the plan for one ordering (its `name` rides on the plan for the snapshot). */
const planForOrdering = (
  input: NestingInput,
  ordering: (typeof ORDERINGS)[number],
  ctx: ReturnType<typeof contextFor>,
): NestingPlan => ({
  sheets: packItems(orderBy(input.parts, ordering), ctx.masks, ctx.cols, ctx.rows, ctx.marginMm),
  ordering: ordering.name,
})

/** Pack under a single named ordering — exposed for the benchmark + tests (single-start comparison). */
export const packOrdered = (input: NestingInput, ordering: OrderingName): NestingPlan =>
  planForOrdering(
    input,
    ORDERINGS.find((o) => o.name === ordering)!,
    contextFor(input),
  )

/**
 * Multi-start (FT-150): pack under **every** ordering in `ORDERINGS` and keep the plan with the **fewest
 * sheets**, replacing only on a strict improvement so the lowest-priority-index ordering wins ties. The
 * per-part masks are built once and reused across orderings. Deterministic: no clock, no RNG.
 */
const pack = (input: NestingInput): NestingPlan => {
  const ctx = contextFor(input)
  let best: NestingPlan | null = null
  for (const ordering of ORDERINGS) {
    const candidate = planForOrdering(input, ordering, ctx)
    if (best === null || candidate.sheets.length < best.sheets.length) best = candidate
  }
  return best! // ORDERINGS is non-empty, so best is always assigned.
}

/** The ACCURATE true-shape strategy — a stateless, pure implementation of {@link NestingStrategy}. */
export const polygonNestingStrategy: NestingStrategy = { pack }
