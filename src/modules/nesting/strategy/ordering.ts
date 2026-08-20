/**
 * The deterministic part-ordering rules (FT-060 · R2; extended for multi-start in FT-150). Applied before
 * packing so the same inputs always produce the same plan (reproducibility + snapshot tests). The winning
 * ordering is recorded in `RunSnapshot.ordering`. Pure, no RNG. See the parent § Determinism and the
 * FT-150 story.
 */
import type { NestingInputPart } from "@/modules/nesting/domain/nesting-plan"
import type { BoundingBox } from "@/shared/utils/geometry"

/** One placement slot after quantity expansion — a single copy of a part, awaiting a position. */
export interface OrderedItem {
  readonly partId: string
  readonly boundingBox: BoundingBox
  readonly expansionIndex: number // 0..quantity-1 — keeps a part's own copies in a fixed order
}

/**
 * The fixed set of ordering rules multi-start packs under (FT-150). The array order **is** the priority:
 * when two orderings yield the same sheet count, the lowest index wins (the packer's deterministic
 * tie-break). Keep them fixed — add more only when the benchmark justifies it.
 */
export type OrderingName = "bboxAreaDesc" | "heightDesc" | "widthDesc" | "perimeterDesc"

const width = (b: BoundingBox): number => b.maxX - b.minX
const height = (b: BoundingBox): number => b.maxY - b.minY

/** Each ordering ranks items by `key` **descending** (largest first — the first-fit-decreasing basis). */
interface Ordering {
  readonly name: OrderingName
  readonly key: (b: BoundingBox) => number
}

/** Priority order (index 0 wins ties). */
export const ORDERINGS: readonly Ordering[] = [
  { name: "bboxAreaDesc", key: (b) => width(b) * height(b) },
  { name: "heightDesc", key: (b) => height(b) },
  { name: "widthDesc", key: (b) => width(b) },
  { name: "perimeterDesc", key: (b) => 2 * (width(b) + height(b)) },
]

/**
 * Expand each part to `quantity` items, then sort by:
 *   1. the ordering's `key` DESCENDING (largest first),
 *   2. tie-break `partId` by UTF-16 code-unit order (the FT-040 handle comparator; NEVER `localeCompare`,
 *      which drifts by ICU/locale),
 *   3. then `expansionIndex` ascending.
 * The comparator is total (every tie is resolved), so the result is fully deterministic.
 */
export const orderBy = (parts: readonly NestingInputPart[], ordering: Ordering): OrderedItem[] => {
  const items: OrderedItem[] = []
  for (const part of parts) {
    for (let i = 0; i < part.quantity; i++) {
      items.push({ partId: part.partId, boundingBox: part.boundingBox, expansionIndex: i })
    }
  }
  return items.sort((a, b) => {
    const keyDelta = ordering.key(b.boundingBox) - ordering.key(a.boundingBox)
    if (keyDelta !== 0) return keyDelta
    if (a.partId !== b.partId) return a.partId < b.partId ? -1 : 1
    return a.expansionIndex - b.expansionIndex
  })
}

/** The default single ordering (bbox area descending) — the FT-060 rule and the priority-0 ordering. */
export const orderParts = (parts: readonly NestingInputPart[]): OrderedItem[] =>
  orderBy(parts, ORDERINGS[0]!)
