"use server"

import { revalidatePath } from "next/cache"

import { nestingErrorPresentation } from "@/modules/nesting/map-nesting-error"
import type {
  NestingJobView,
  SheetView,
  StockGroup,
} from "@/modules/nesting/services/nesting.service"
import { runNestingSchema } from "@/modules/nesting/validators/nesting-run-validators"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import { requireUser } from "@/server/auth/session"
import { nestingService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Nesting dashboard Server Action (FT-060 · R4 · C2). App-glue only, mirroring `parts-actions.ts` /
 * `nesting-parameters-actions.ts`: authenticate (`requireUser`), validate well-formedness (shared R3
 * Zod), delegate to `nestingService`, revalidate the project detail. Business logic (ownership, the
 * readiness gate, the work cap, the atomic persist + status advance) lives in the service — the action
 * never sees a client user id, always the **session** user.
 *
 * Two key families, never mixed (the `projects`/`parts` precedent): a **Zod** failure returns the
 * failing issue's message (a `validation.*` key); a service **`NestingError`** returns
 * `nestingErrorPresentation[code].key` (an `errors.*` key). The REST route (C1) is the canonical HTTP
 * surface; this action is the dashboard adapter over the **same** `nestingService` — no duplicated
 * logic, no HTTP self-call.
 */

const GENERIC = "errors.generic"

/**
 * A translated-error descriptor: the i18n `key` (under the `nesting` namespace) plus optional ICU
 * `params`. Most errors are param-less; `MIXED_MATERIAL_THICKNESS` (FT-130) passes the enumerated
 * conflicting stock groups so the message is immediately actionable.
 */
export interface RunErrorView {
  readonly key: string
  readonly params?: Record<string, string | number>
}

export type RunNestingResult =
  | { readonly ok: true; readonly job: NestingJobView; readonly sheets: readonly SheetView[] }
  | { readonly ok: false; readonly error: RunErrorView }

/** "Steel 6 mm, Aluminium 3 mm" — the groups arrive pre-sorted (material ASC → thickness ASC). */
const formatStockGroups = (groups: readonly StockGroup[]): string =>
  groups.map((g) => `${g.material} ${g.thickness} mm`).join(", ")

/**
 * Run a nesting job for a project. The service reads the confirmed parts + parameters server-side.
 * `mode` (FT-170) is optional and defaults to FAST via the schema, so it stays backward-compatible.
 */
export async function runNestingAction(input: {
  projectId: string
  mode?: "FAST" | "ACCURATE"
}): Promise<RunNestingResult> {
  // May redirect to /login when unauthenticated — intentionally outside the try/catch.
  const session = await requireUser()

  const parsed = runNestingSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: { key: parsed.error.issues[0]?.message ?? GENERIC } }

  try {
    const result = await nestingService.run(
      session.user.id,
      parsed.data.projectId,
      parsed.data.mode,
    )
    if (!result.ok) {
      logger.warn("nesting run rejected", {
        event: "nesting_run_rejected",
        userId: session.user.id,
      })
      const key = nestingErrorPresentation[result.error.code].key
      // FT-130 — name the conflicting stock groups so the engineer can act without support.
      const params = result.error.stockGroups
        ? { groups: formatStockGroups(result.error.stockGroups) }
        : undefined
      return { ok: false, error: { key, params } }
    }

    revalidatePath(PROJECT_ROUTES.detail(parsed.data.projectId))
    logger.info("nesting run", {
      event: "nesting_run",
      userId: session.user.id,
      sheets: result.value.sheets.length,
    })
    return { ok: true, job: result.value.job, sheets: result.value.sheets }
  } catch (error) {
    logger.error(
      "nesting run failed",
      { event: "nesting_run_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown nesting run error"),
    )
    return { ok: false, error: { key: GENERIC } }
  }
}
