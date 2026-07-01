/**
 * Feature flags (FT-000 · R7, ADR-009).
 *
 * Typed, config-driven, **static per deployment** — no hosted provider. Read a flag
 * with `featureFlags.isEnabled("...")` from Server Components, Client Components, or
 * Server Actions (this module is client-safe: pure config, no secrets, no DB). Flip a
 * flag by editing `defaultFlags` — a reviewed code change, which is the intent.
 *
 * `createFeatureFlagService` is the swap point: a hosted provider (e.g. Vercel Flags,
 * LaunchDarkly) can implement `FeatureFlagService` later with no caller changes.
 * Never gate security-sensitive logic on a flag alone.
 */

/** Canonical set of flags. Adding one here forces a default in `defaultFlags`. */
export type FeatureFlag = "accurateNesting" | "aiPdfParsing" | "dxfExport"

export type FeatureFlagConfig = Readonly<Record<FeatureFlag, boolean>>

/** Seed flags — all off; experimental capabilities ship dark until revealed. */
export const defaultFlags: FeatureFlagConfig = {
  accurateNesting: false, // experimental polygon nesting (FT-060)
  aiPdfParsing: false, // future AI-assisted drawing extraction (roadmap)
  dxfExport: false, // future DXF export (roadmap)
}

export interface FeatureFlagService {
  isEnabled(flag: FeatureFlag): boolean
  all(): FeatureFlagConfig
}

/**
 * Build a flag service over a static config. Injectable for tests (pass a config with
 * a flag flipped on) and replaceable by a hosted provider behind the same interface.
 */
export const createFeatureFlagService = (config: FeatureFlagConfig): FeatureFlagService => {
  const flags: FeatureFlagConfig = Object.freeze({ ...config })

  return Object.freeze({
    isEnabled: (flag: FeatureFlag): boolean => flags[flag],
    all: (): FeatureFlagConfig => flags,
  })
}

/** Default app-wide instance. */
export const featureFlags = createFeatureFlagService(defaultFlags)
