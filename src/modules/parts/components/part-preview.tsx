import { cn } from "@/lib/utils"

import type { BoundingBox, Polygon } from "../domain/geometry"
import { polygonToSvgPath } from "../svg/polygon-to-svg-path"

/**
 * SVG preview of a detected/confirmed part (FT-040 · R6 · §3) — an **isomorphic, pure** leaf
 * (RSC-renderable, no hooks, no state): a `Polygon` + `BoundingBox` in → an `<svg>` out. The `d` comes
 * from `polygonToSvgPath` (R3) **unchanged**; this component owns only the `viewBox` + the **Y-flip**
 * the helper documented it does not apply (geometry is Y-up, SVG is Y-down).
 *
 * `pad` is the **sole clip guard**: with `vectorEffect="non-scaling-stroke"` the outline has
 * screen-space width, so a zero pad would clip the half-stroke at any bbox — never optimize it to zero,
 * and never rely on `overflow` (it would leak the stroke past the box into a neighbouring card).
 * Colors use semantic tokens (`stroke-current`), dark-mode-safe, never a hardcoded hex.
 *
 * Degenerate guard: an empty polygon (`d === ""`) or a non-positive / non-finite bbox renders a neutral
 * placeholder, never a broken `viewBox` (`NaN`/zero width). `label` is the required accessible name —
 * the parent supplies it already-translated so this leaf stays translation-free.
 */
export function PartPreview({
  polygon,
  boundingBox,
  label,
  className,
}: {
  polygon: Polygon
  boundingBox: BoundingBox
  label: string
  className?: string
}) {
  const { minX, minY, maxX, maxY } = boundingBox
  const w = maxX - minX
  const h = maxY - minY
  const d = polygonToSvgPath(polygon)

  const degenerate = d === "" || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0
  if (degenerate) {
    return (
      <span
        role="img"
        aria-label={label}
        className={cn(
          "flex items-center justify-center text-muted-foreground select-none",
          className,
        )}
      >
        —
      </span>
    )
  }

  const pad = Math.max(w, h) * 0.05

  return (
    <svg
      viewBox={`${minX - pad} ${-maxY - pad} ${w + 2 * pad} ${h + 2 * pad}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label}
      className={cn("text-foreground", className)}
    >
      <g transform="scale(1,-1)">
        <path
          d={d}
          className="fill-none stroke-current"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  )
}
