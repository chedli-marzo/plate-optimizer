/**
 * Shared drawing theme for sheet layouts — the SINGLE source for the visual constants used by **both**
 * renderers: the FT-070 on-screen SVG (`SheetLayout`) and the FT-080 PDF (`ReportDocument`). Keeping them
 * here means the two stay visually aligned as either evolves.
 *
 * **Colors are split by medium on purpose.** The SVG is theme-aware and uses semantic Tailwind classes
 * (dark-mode), so it consumes only the numeric constants below (stroke widths, dash, pad). The PDF is
 * print-only (not theme-aware), so it uses the fixed {@link PDF_COLORS} palette. Only the *geometry*
 * constants are truly shared; the palettes are per-medium.
 */

/** Sheet-outline stroke width (screen px / PDF pt). */
export const SHEET_STROKE_WIDTH = 1.5
/** Placed-part outline stroke width. */
export const PART_STROKE_WIDTH = 1.5
/** Edge-margin guide stroke width. */
export const MARGIN_STROKE_WIDTH = 1
/** Edge-margin guide dash pattern (SVG `stroke-dasharray`). */
export const MARGIN_DASH = "4 3"
/** viewBox padding as a fraction of the larger sheet dimension. */
export const VIEWBOX_PAD_RATIO = 0.02

/** Fixed print palette for the PDF (the SVG uses semantic Tailwind classes instead — see above). */
export const PDF_COLORS = {
  sheetFill: "#f4f4f5", // zinc-100
  sheetStroke: "#d4d4d8", // zinc-300
  margin: "#a1a1aa", // zinc-400
  partFill: "#dbeafe", // blue-100
  partStroke: "#2563eb", // blue-600
  heading: "#18181b", // zinc-900
  text: "#3f3f46", // zinc-700
  muted: "#71717a", // zinc-500
  border: "#e4e4e7", // zinc-200
} as const
