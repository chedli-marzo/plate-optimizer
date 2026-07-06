/**
 * Human-readable byte size (FT-030 · R6) — a pure, locale-aware formatter for the file list.
 * Steps through B → KB → MB → GB in binary (1024) steps; the number part is localized via
 * `Intl.NumberFormat` (grouping + decimal separator), the unit is a fixed symbol (`B`/`KB`/…,
 * not translated — these are conventional and locale-stable). Whole bytes show no decimals; scaled
 * units show one. Kept in the module (an upload display concern), not `shared/`, until a second
 * caller earns the move.
 *
 * Defensive on bad input (`NaN`, negatives, `Infinity`) → `"0 B"`, so a corrupt `sizeBytes` never
 * renders garbage.
 */
const UNITS = ["B", "KB", "MB", "GB"] as const
const STEP = 1024

export function formatBytes(bytes: number, locale?: string): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"

  let value = bytes
  let unit = 0
  while (value >= STEP && unit < UNITS.length - 1) {
    value /= STEP
    unit += 1
  }

  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value)
  return `${formatted} ${UNITS[unit]}`
}
