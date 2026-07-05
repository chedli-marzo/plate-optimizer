/**
 * DXF `$INSUNITS` header code → millimetre scale factor (FT-040 · R2).
 *
 * A lookup object (not a `switch`) so adding unit codes later is a one-line change. Codes not
 * listed — including `0` (unitless) and any absent/unknown value — fall back to `1` (assume mm,
 * the fabrication default; see 04-dxf-parsing.md § Units). All stored geometry is therefore mm.
 */
export const INSUNITS_TO_MM: Record<number, number> = {
  1: 25.4, // inch
  2: 304.8, // foot
  4: 1, // millimetre
  5: 10, // centimetre
  6: 1000, // metre
}

/** Resolve a `$INSUNITS` code to its mm factor; unknown/absent → `1` (assume mm). */
export const insunitsToMm = (code: number | undefined): number =>
  (code === undefined ? undefined : INSUNITS_TO_MM[code]) ?? 1
