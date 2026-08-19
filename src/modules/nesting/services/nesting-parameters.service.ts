import "server-only"

import { err, ok, type Result } from "@/server/result"

import {
  DEFAULT_NESTING_PARAMETERS,
  type NestingParametersValues,
} from "../constants/default-nesting-parameters"
import type {
  NestingParametersRepository,
  NestingParametersView,
} from "../repositories/nesting-parameters.repository"
import { validateNestingParameters } from "../validators/nesting-parameters-validators"

// Re-export the values type through the service — the sanctioned import for the transport layer
// (ADR-012: routes/actions depend on the service, never a repository/constant directly).
export type { NestingParametersValues } from "../constants/default-nesting-parameters"

/**
 * Nesting-parameters service (FT-050 · R2) — a thin, two-operation config service over the single
 * `NestingParameters` row (contrast FT-040's multi-step `ParseService`). **No transaction, no lock, no
 * status change** (saving parameters never advances `Project.status` — the parent invariant), so it
 * needs only the ownership slice of `ProjectService`.
 *
 * **Ownership is transitive through the project** (the FT-040 pattern): every method resolves the
 * parent project through `projects` (a {@link ProjectAccessPort}); a missing/foreign project collapses
 * uniformly to `NOT_FOUND`. `modules/nesting` never imports `modules/projects`; it reaches the project
 * only through this injected structural port (DI satisfies it with the real `ProjectService`).
 */

export type NestingParamsErrorCode = "NOT_FOUND" | "INVALID_FIELDS" | "INTERNAL"

export interface NestingParamsError {
  readonly code: NestingParamsErrorCode
  /** Original cause for server-side logging only — never sent to a client. */
  readonly cause?: unknown
}

const nestingParamsError = (code: NestingParamsErrorCode, cause?: unknown): NestingParamsError => ({
  code,
  cause,
})

/**
 * The ownership slice of `ProjectService` — reduced to the single method FT-050 needs (no
 * `advanceStatus`: this feature never changes project status). The real `ProjectService.get` returns
 * `Result<Project, ProjectError>`, which structurally satisfies this.
 */
export interface ProjectAccessPort {
  get(userId: string, id: string): Promise<Result<{ id: string }, { code: string }>>
}

/** Project the full row view down to the public field values (drop id/projectId/timestamps). */
const toValues = (view: NestingParametersView): NestingParametersValues => ({
  sheetWidth: view.sheetWidth,
  sheetHeight: view.sheetHeight,
  sheetThickness: view.sheetThickness,
  material: view.material,
  pricingMode: view.pricingMode,
  pricePerSheet: view.pricePerSheet,
  pricePerKg: view.pricePerKg,
  materialDensity: view.materialDensity,
  kerf: view.kerf,
  minSpacing: view.minSpacing,
  edgeMargin: view.edgeMargin,
  rotationMode: view.rotationMode,
})

/**
 * The cutting-constraint subset a caller may seed into the empty-form defaults (FT-090). When a project
 * has **no saved row**, `getForProject` merges this over `DEFAULT_NESTING_PARAMETERS` so the review form
 * prefills from the user's saved defaults. Deliberately generic (kerf/spacing/margin, not "preferences")
 * — `modules/nesting` stays ignorant of the preferences feature; the page maps prefs → seed at the
 * composition edge. A saved row ignores the seed (never overwrites persisted values).
 */
export type NestingParameterSeed = Pick<
  NestingParametersValues,
  "kerf" | "minSpacing" | "edgeMargin"
>

export interface NestingParametersService {
  getForProject(
    userId: string,
    projectId: string,
    seed?: NestingParameterSeed,
  ): Promise<Result<NestingParametersValues, NestingParamsError>>
  saveForProject(
    userId: string,
    projectId: string,
    fields: unknown,
  ): Promise<Result<NestingParametersValues, NestingParamsError>>
}

export function createNestingParametersService({
  repo,
  projects,
}: {
  repo: NestingParametersRepository
  projects: ProjectAccessPort
}): NestingParametersService {
  return {
    async getForProject(userId, projectId, seed) {
      const owned = await projects.get(userId, projectId)
      if (!owned.ok) return err(nestingParamsError("NOT_FOUND", owned.error))

      const found = await repo.findByProject({ projectId })
      if (!found.ok) return err(nestingParamsError("INTERNAL", found.error))

      // A saved row wins untouched. A missing row is not an error — it is the app defaults, with the
      // caller's optional per-field seed (FT-090 user preferences) merged in so the form prefills.
      if (found.value) return ok(toValues(found.value))
      return ok(seed ? { ...DEFAULT_NESTING_PARAMETERS, ...seed } : DEFAULT_NESTING_PARAMETERS)
    },

    async saveForProject(userId, projectId, fields) {
      const owned = await projects.get(userId, projectId)
      if (!owned.ok) return err(nestingParamsError("NOT_FOUND", owned.error))

      const validated = validateNestingParameters(fields)
      if (!validated.ok) return err(nestingParamsError("INVALID_FIELDS"))

      const saved = await repo.upsert({ projectId, data: validated.value })
      if (!saved.ok) return err(nestingParamsError("INTERNAL", saved.error))

      return ok(toValues(saved.value))
    },
  }
}
