import { polygonToSvgPath } from "@/shared/utils/geometry"
import type { SheetLayoutView } from "@/shared/reporting/sheet-layout"
import {
  MARGIN_DASH,
  MARGIN_STROKE_WIDTH,
  PART_STROKE_WIDTH,
  SHEET_STROKE_WIDTH,
  VIEWBOX_PAD_RATIO,
} from "@/shared/reporting/theme"

import { cn } from "@/lib/utils"

/**
 * SVG of one nested sheet (FT-070 · R2) — an **isomorphic, pure** leaf (RSC-renderable, no hooks, no
 * state, no data fetching): a {@link SheetLayoutView} + the run's sheet dimensions in, an `<svg>` out.
 * The `PartPreview` precedent (FT-040): the `d` string comes from {@link polygonToSvgPath} **unchanged**,
 * and this component owns only the `viewBox` + the **Y-flip** the serializer documents it does not apply
 * (geometry is Y-up, SVG is Y-down).
 *
 * **Presentation attributes only.** Each part's position + rotation are already baked into its absolute
 * polygon by the R1 geometry transform, so a part is a plain `<path d>` — never a `<path transform>` and
 * never a CSS transform. Colors are semantic tokens (dark-mode-safe), never a hex. The only screen
 * transform is the whole-sheet Y-flip.
 *
 * Degenerate guard: a non-finite / non-positive sheet renders a neutral placeholder (never a broken
 * `viewBox`); a degenerate part polygon (`d === ""`) is skipped. `label` is the required, already-
 * translated accessible name — this leaf stays translation-free.
 */
export function SheetLayout({
  sheet,
  sheetWidth,
  sheetHeight,
  edgeMargin,
  label,
  className,
}: {
  sheet: SheetLayoutView
  sheetWidth: number
  sheetHeight: number
  edgeMargin: number
  label: string
  className?: string
}) {
  const degenerate =
    !Number.isFinite(sheetWidth) ||
    !Number.isFinite(sheetHeight) ||
    sheetWidth <= 0 ||
    sheetHeight <= 0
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

  const pad = Math.max(sheetWidth, sheetHeight) * VIEWBOX_PAD_RATIO
  const usableWidth = sheetWidth - 2 * edgeMargin
  const usableHeight = sheetHeight - 2 * edgeMargin
  const showMargin = edgeMargin > 0 && usableWidth > 0 && usableHeight > 0

  return (
    <svg
      viewBox={`${-pad} ${-sheetHeight - pad} ${sheetWidth + 2 * pad} ${sheetHeight + 2 * pad}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={label}
      className={cn("text-foreground", className)}
    >
      <g transform="scale(1,-1)">
        {/* Full sheet outline. */}
        <rect
          x={0}
          y={0}
          width={sheetWidth}
          height={sheetHeight}
          className="fill-muted/30 stroke-border"
          strokeWidth={SHEET_STROKE_WIDTH}
          vectorEffect="non-scaling-stroke"
        />
        {/* Edge-margin usable-area guide (dashed). */}
        {showMargin ? (
          <rect
            x={edgeMargin}
            y={edgeMargin}
            width={usableWidth}
            height={usableHeight}
            className="fill-none stroke-muted-foreground/50"
            strokeWidth={MARGIN_STROKE_WIDTH}
            strokeDasharray={MARGIN_DASH}
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {/* Placed parts — geometry baked into the path (no per-part transform). */}
        {sheet.parts.map((part, index) => {
          const d = polygonToSvgPath(part.polygon)
          if (d === "") return null
          return (
            <path
              key={`${part.partId}-${index}`}
              d={d}
              className="fill-primary/20 stroke-primary"
              strokeWidth={PART_STROKE_WIDTH}
              vectorEffect="non-scaling-stroke"
            >
              <title>{part.partId}</title>
            </path>
          )
        })}
      </g>
    </svg>
  )
}
