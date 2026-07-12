import type { PreferredUnits } from "@/server/db"

/**
 * The editable user-preference field values (FT-090) — the settings form's shape and the
 * {@link PreferencesService} public contract. **Not** the DB row: no `id`/`userId`/timestamps (those
 * stay in the repository's `UserPreferencesView`).
 *
 * Stores only what has no home elsewhere: the default cutting constraints that prefill a new project's
 * parameters, and the preferred display unit. Theme + language are intentionally absent — they keep
 * their existing `next-themes` (localStorage) / `LOCALE` cookie mechanisms.
 */
export interface UserPreferencesValues {
  readonly defaultKerf: number // mm, >= 0
  readonly defaultMinSpacing: number // mm, >= 0
  readonly defaultEdgeMargin: number // mm, >= 0
  readonly units: PreferredUnits
}

/**
 * The single source of truth for empty-form defaults (FT-090). As with `DEFAULT_NESTING_PARAMETERS`,
 * an upsert always writes a full validated set, so this constant is the ONLY place preference defaults
 * live. The cutting-constraint values deliberately mirror `DEFAULT_NESTING_PARAMETERS` (kerf/minSpacing/
 * edgeMargin) so an untouched user gets the same fabrication defaults a project would — duplicated as
 * three literals rather than imported, because `modules/preferences` must not import `modules/nesting`
 * (ADR-012 boundaries). `units` defaults to millimeters, the canonical internal unit.
 */
export const DEFAULT_USER_PREFERENCES: UserPreferencesValues = {
  defaultKerf: 0.2,
  defaultMinSpacing: 5,
  defaultEdgeMargin: 10,
  units: "MM",
}
