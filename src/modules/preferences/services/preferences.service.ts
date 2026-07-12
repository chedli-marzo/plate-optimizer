import "server-only"

import { err, ok, type Result } from "@/server/result"

import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferencesValues,
} from "../constants/default-preferences"
import type {
  UserPreferencesRepository,
  UserPreferencesView,
} from "../repositories/user-preferences.repository"
import { validateUserPreferences } from "../validators/preferences-validators"

// Re-export the values type through the service — the sanctioned import for the transport layer
// (ADR-012: actions depend on the service, never a repository/constant directly).
export type { UserPreferencesValues } from "../constants/default-preferences"

/**
 * Preferences service (FT-090) — a thin, two-operation config service over the single
 * `UserPreferences` row (mirrors FT-050's `NestingParametersService`). **No transaction, no status
 * change**: saving preferences is a single-row upsert that touches nothing else.
 *
 * Unlike the nesting-parameters service there is **no ownership port** — the owner is always the
 * session user, whose id the action passes in (never taken from client input), so there is no foreign
 * row to guard against and thus no `NOT_FOUND`. A missing row is not an error: it collapses to
 * `DEFAULT_USER_PREFERENCES` (the settings form is always populated).
 */

export type PreferencesErrorCode = "INVALID_FIELDS" | "INTERNAL"

export interface PreferencesError {
  readonly code: PreferencesErrorCode
  /** Original cause for server-side logging only — never sent to a client. */
  readonly cause?: unknown
}

const preferencesError = (code: PreferencesErrorCode, cause?: unknown): PreferencesError => ({
  code,
  cause,
})

/** Project the full row view down to the public field values (drop id/userId/timestamps). */
const toValues = (view: UserPreferencesView): UserPreferencesValues => ({
  defaultKerf: view.defaultKerf,
  defaultMinSpacing: view.defaultMinSpacing,
  defaultEdgeMargin: view.defaultEdgeMargin,
  units: view.units,
})

export interface PreferencesService {
  get(userId: string): Promise<Result<UserPreferencesValues, PreferencesError>>
  update(userId: string, fields: unknown): Promise<Result<UserPreferencesValues, PreferencesError>>
}

export function createPreferencesService({
  repo,
}: {
  repo: UserPreferencesRepository
}): PreferencesService {
  return {
    async get(userId) {
      const found = await repo.findByUser({ userId })
      if (!found.ok) return err(preferencesError("INTERNAL", found.error))

      // A missing row is not an error — it is the defaults (form always populated).
      return ok(found.value ? toValues(found.value) : DEFAULT_USER_PREFERENCES)
    },

    async update(userId, fields) {
      const validated = validateUserPreferences(fields)
      if (!validated.ok) return err(preferencesError("INVALID_FIELDS"))

      const saved = await repo.upsert({ userId, data: validated.value })
      if (!saved.ok) return err(preferencesError("INTERNAL", saved.error))

      return ok(toValues(saved.value))
    },
  }
}
