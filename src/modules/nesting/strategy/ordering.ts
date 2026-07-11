/**
 * The deterministic part-ordering rule (FT-060 · R2), applied before packing so the same inputs always
 * produce the same plan (reproducibility + snapshot tests). Recorded in `RunSnapshot.ordering` as
 * `"bboxAreaDesc"`. Pure, no RNG. See the parent § Determinism.
 */
import type { NestingInputPart } from "@/modules/nesting/domain/nesting-plan"
import type { BoundingBox } from "@/shared/utils/geometry"

/** One placement slot after quantity expansion — a single copy of a part, awaiting a position. */
export interface OrderedItem {
  readonly partId: string
  readonly boundingBox: BoundingBox
  readonly expansionIndex: number // 0..quantity-1 — keeps a part's own copies in a fixed order
}

const bboxArea = (b: BoundingBox): number => (b.maxX - b.minX) * (b.maxY - b.minY)

/**
 * Expand each part to `quantity` items, then sort by:
 *   1. bounding-box AREA descending (largest first — the first-fit-decreasing basis),
 *   2. tie-break `partId` by UTF-16 code-unit order (the FT-040 handle comparator; NEVER `localeCompare`,
 *      which drifts by ICU/locale),
 *   3. then `expansionIndex` ascending.
 * The comparator is total (every tie is resolved), so the result is fully deterministic.
 */
export const orderParts = (parts: readonly NestingInputPart[]): OrderedItem[] => {
  const items: OrderedItem[] = []
  for (const part of parts) {
    for (let i = 0; i < part.quantity; i++) {
      items.push({ partId: part.partId, boundingBox: part.boundingBox, expansionIndex: i })
    }
  }
  return items.sort((a, b) => {
    const areaDelta = bboxArea(b.boundingBox) - bboxArea(a.boundingBox)
    if (areaDelta !== 0) return areaDelta
    if (a.partId !== b.partId) return a.partId < b.partId ? -1 : 1
    return a.expansionIndex - b.expansionIndex
  })
}
