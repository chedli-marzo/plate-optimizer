/**
 * Swappable screenshot slots (FT-110, decision 1: synthesized visuals now, real PNGs later). To use a
 * real screenshot, drop the file in `public/marketing/` and set its path here — {@link MediaSlot} then
 * renders it with `next/image` instead of the synthesized fallback, with no other code change. All null
 * today (no real screenshots have been captured). Keys map to the spec's screenshot order (§7).
 */
export interface Screenshots {
  readonly hero: string | null
  readonly dashboard: string | null
  readonly project: string | null
  readonly detection: string | null
  readonly parts: string | null
  readonly viewer: string | null
  readonly report: string | null
}

export const SCREENSHOTS: Screenshots = {
  hero: null,
  dashboard: null,
  project: null,
  detection: null,
  parts: null,
  viewer: null,
  report: null,
}
