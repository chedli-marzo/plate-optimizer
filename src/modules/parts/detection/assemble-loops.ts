/**
 * Loop assembly (FT-120 · R2) — the topology component that stitches loose open segments (`LINE`,
 * `ARC`, elliptical arc, open `SPLINE`, open polyline) into closed rings, the single biggest
 * real-world coverage gap: most CAD/laser exports emit an outline as a chain of disconnected segments
 * rather than one closed entity.
 *
 * Pure, synchronous, and **total — never throws.** Segments in → `DetectedPartCandidate`s (one per
 * assembled, validated, top-level ring) + `ParseWarning`s for everything that cannot become a part.
 * No I/O, no Prisma, no env: `loopTolerance` is injected (R4 wires `LOOP_TOLERANCE`).
 *
 * Pipeline: cluster endpoints into nodes (spatial hash for speed, **Euclidean distance decides
 * equality** — the hash is only an accelerator) → dedup exact-duplicate edges → classify node degrees
 * (>2 ⇒ `AMBIGUOUS_JUNCTION`, never guessed) → walk each all-degree-2 component into a ring → validate
 * (area + **self-intersection**) → classify **containment** (contained rings ⇒ `INNER_LOOP_UNSUPPORTED`,
 * holes deferred). See `docs/features/12-shape-support/12-shape-support.md` R2.
 */
import type { BoundingBox, Point, Polygon } from "../domain/geometry"
import type { DetectedPartCandidate, ParseWarning } from "../domain/parsed-drawing"
import {
  collapseDuplicatePoints,
  computeBoundingBox,
  ensureCcw,
  EPSILON,
  isSimplePolygon,
  pointInPolygon,
  signedArea,
} from "./geometry-ops"

/** An open segment to be stitched: an ordered point chain (≥ 2 points) with its source handle. */
export interface OpenSegment {
  readonly handle: string
  readonly points: Polygon
}

/** Lexicographic (UTF-16) min, matching `bySourceEntityHandle` — the deterministic loop key. */
const minHandle = (handles: readonly string[]): string =>
  handles.reduce((min, h) => (h < min ? h : min))

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

interface Edge {
  readonly handle: string
  readonly a: number // start node id
  readonly b: number // end node id
  readonly points: Polygon
}

export const assembleLoops = (
  segments: readonly OpenSegment[],
  options: { readonly loopTolerance: number },
): { parts: DetectedPartCandidate[]; warnings: ParseWarning[] } => {
  const warnings: ParseWarning[] = []
  if (segments.length === 0) return { parts: [], warnings }

  const tol = Math.max(options.loopTolerance, EPSILON)

  // ── 1. Node clustering. Grid cells of side `tol`; a candidate is the same node only if within `tol`
  //       Euclidean distance (the grid is an accelerator, not the equality test). ─────────────────
  const nodes: Point[] = []
  const grid = new Map<string, number[]>()
  const cellId = (v: number): number => Math.floor(v / tol)
  const nodeOf = (pt: Point): number => {
    const cx = cellId(pt.x)
    const cy = cellId(pt.y)
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        for (const id of grid.get(`${gx},${gy}`) ?? []) {
          if (distance(nodes[id]!, pt) <= tol) return id
        }
      }
    }
    const id = nodes.length
    nodes.push(pt)
    const key = `${cx},${cy}`
    const bucket = grid.get(key)
    if (bucket) bucket.push(id)
    else grid.set(key, [id])
    return id
  }

  // ── 2. Build edges (dropping zero-length segments) and dedup exact duplicates. ──────────────────
  const edges: Edge[] = []
  const seen = new Set<string>()
  for (const s of segments) {
    const first = s.points[0]
    const last = s.points[s.points.length - 1]
    if (first === undefined || last === undefined) continue
    const a = nodeOf(first)
    const b = nodeOf(last)
    if (a === b) {
      // A segment whose ends collapse to one node encloses no stitchable edge (zero-length or a
      // self-closed loop entity that belongs on the closed-entity path, not here).
      warnings.push({ code: "DEGENERATE", handle: s.handle })
      continue
    }
    // Exact-duplicate key: same unordered node pair + same point count (a good-enough signature to
    // drop redundant coincident segments without discarding a genuine 2-edge lens of differing shape).
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    const sig = `${lo}-${hi}-${s.points.length}`
    if (seen.has(sig)) continue
    seen.add(sig)
    edges.push({ handle: s.handle, a, b, points: s.points })
  }

  // ── 3. Degree classification. A node where > 2 edges meet is an ambiguous junction. ─────────────
  const degree = new Array<number>(nodes.length).fill(0)
  for (const e of edges) {
    degree[e.a]!++
    degree[e.b]!++
  }
  const walkable: Edge[] = []
  for (const e of edges) {
    if (degree[e.a]! > 2 || degree[e.b]! > 2)
      warnings.push({ code: "AMBIGUOUS_JUNCTION", handle: e.handle })
    else walkable.push(e)
  }

  // ── 4. Component + cycle detection over the walkable subgraph. Recompute degree within it: a node
  //       that dropped to degree 1 (a dead end after removing ambiguous edges) cannot close. ───────
  const incident = new Map<number, number[]>() // node id → walkable edge indices
  const subDegree = new Map<number, number>()
  walkable.forEach((e, i) => {
    for (const node of [e.a, e.b]) {
      ;(incident.get(node) ?? incident.set(node, []).get(node)!).push(i)
      subDegree.set(node, (subDegree.get(node) ?? 0) + 1)
    }
  })

  interface Ring {
    readonly polygon: Polygon
    readonly handles: string[]
  }
  const rings: Ring[] = []
  const visited = new Array<boolean>(walkable.length).fill(false)

  for (let start = 0; start < walkable.length; start++) {
    if (visited[start]) continue
    // BFS the connected component of edge `start`.
    const componentEdges: number[] = []
    const stack = [start]
    visited[start] = true
    while (stack.length) {
      const ei = stack.pop()!
      componentEdges.push(ei)
      const e = walkable[ei]!
      for (const node of [e.a, e.b]) {
        for (const next of incident.get(node) ?? []) {
          if (!visited[next]) {
            visited[next] = true
            stack.push(next)
          }
        }
      }
    }
    // A component is a single closed cycle iff every one of its nodes has degree exactly 2.
    const componentNodes = new Set<number>()
    for (const ei of componentEdges) {
      componentNodes.add(walkable[ei]!.a)
      componentNodes.add(walkable[ei]!.b)
    }
    const isCycle = [...componentNodes].every((n) => subDegree.get(n) === 2)
    if (!isCycle) {
      // An open chain (or fragment left after ambiguous-edge removal) — cannot form a part.
      for (const ei of componentEdges)
        warnings.push({ code: "OPEN_LOOP", handle: walkable[ei]!.handle })
      continue
    }
    rings.push(walkCycle(componentEdges, walkable, incident))
  }

  // ── 5. Validate rings (area + simplicity), then classify containment. ───────────────────────────
  interface ValidRing {
    readonly polygon: Polygon
    readonly boundingBox: BoundingBox
    readonly handles: string[]
    readonly seed: string
  }
  const valid: ValidRing[] = []
  for (const ring of rings) {
    const collapsed = collapseDuplicatePoints(ring.polygon)
    const seed = minHandle(ring.handles)
    if (collapsed.length < 3 || Math.abs(signedArea(collapsed)) <= EPSILON) {
      warnings.push({ code: "DEGENERATE", handle: seed })
      continue
    }
    if (!isSimplePolygon(collapsed)) {
      warnings.push({ code: "DEGENERATE", handle: seed })
      continue
    }
    const polygon = ensureCcw(collapsed)
    valid.push({
      polygon,
      boundingBox: computeBoundingBox(polygon),
      handles: [...ring.handles].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)),
      seed,
    })
  }

  const parts: DetectedPartCandidate[] = []
  valid.forEach((ring, i) => {
    // Contained by any other valid ring ⇒ an inner loop (hole); not a part (holes deferred).
    const contained = valid.some(
      (other, j) => j !== i && pointInPolygon(ring.polygon[0]!, other.polygon),
    )
    if (contained) {
      warnings.push({ code: "INNER_LOOP_UNSUPPORTED", handle: ring.seed })
      return
    }
    parts.push({
      polygon: ring.polygon,
      boundingBox: ring.boundingBox,
      sourceEntityType: "STITCHED",
      sourceEntityHandle: ring.seed,
      sourceEntityHandles: ring.handles,
    })
  })

  return { parts, warnings }
}

/** Walk a known all-degree-2 component into an ordered ring, concatenating segment chains at seams. */
const walkCycle = (
  componentEdges: readonly number[],
  walkable: readonly Edge[],
  incident: ReadonlyMap<number, number[]>,
): { polygon: Polygon; handles: string[] } => {
  const used = new Set<number>()
  const first = walkable[componentEdges[0]!]!
  const points: Point[] = [...first.points]
  const handles: string[] = [first.handle]
  used.add(componentEdges[0]!)
  let currentNode = first.b

  // Follow the unique unused continuation at each degree-2 node until the ring closes.
  for (;;) {
    const nextEdgeIndex = (incident.get(currentNode) ?? []).find((i) => !used.has(i))
    if (nextEdgeIndex === undefined) break
    used.add(nextEdgeIndex)
    const edge = walkable[nextEdgeIndex]!
    // Orient the edge so it departs `currentNode`; append its points minus the shared seam vertex.
    const chain = edge.a === currentNode ? edge.points : [...edge.points].reverse()
    for (let i = 1; i < chain.length; i++) points.push(chain[i]!)
    handles.push(edge.handle)
    currentNode = edge.a === currentNode ? edge.b : edge.a
  }
  return { polygon: points, handles }
}
