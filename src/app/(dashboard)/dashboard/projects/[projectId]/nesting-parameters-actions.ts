"use server"

import { revalidatePath } from "next/cache"

import { nestingParamsErrorPresentation } from "@/modules/nesting"
import type { NestingParametersValues } from "@/modules/nesting"
import type { NestingParametersFields } from "@/modules/nesting/validators"
import { nestingParametersSchema, nestingParametersScopeSchema } from "@/modules/nesting/validators"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import { requireUser } from "@/server/auth/session"
import { nestingParametersService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Nesting-parameters dashboard Server Action (FT-050 · R3 · C2). App-glue only, mirroring
 * `parts-actions.ts`: authenticate (`requireUser`), validate well-formedness (the shared R2/R3 Zod),
 * delegate to `nestingParametersService`, revalidate the project detail. Business logic (ownership,
 * the upsert) lives in the service — the action never sees a client user id, always the **session**
 * user.
 *
 * Two error families, never mixed (the FT-040 R5 policy): a **Zod** failure returns the failing issue's
 * message (a `validation.*` key, field-level for the R4 form); a service **`NestingParamsError`**
 * returns `nestingParamsErrorPresentation[code].key` (an `errors.*` key). The `PUT` route (C1) is the
 * canonical HTTP surface; this action is the dashboard adapter over the **same** service — no
 * duplicated logic, no HTTP self-call. There is no read action: the R4 RSC calls
 * `nestingParametersService.getForProject` directly (the parts page precedent).
 */

const GENERIC = "errors.generic"

export type SaveNestingParametersResult =
  | { readonly ok: true; readonly parameters: NestingParametersValues }
  | { readonly ok: false; readonly error: string }

export async function saveNestingParametersAction(
  input: { projectId: string } & NestingParametersFields,
): Promise<SaveNestingParametersResult> {
  // May redirect to /login when unauthenticated — intentionally outside the try/catch.
  const session = await requireUser()

  const scope = nestingParametersScopeSchema.safeParse(input)
  if (!scope.success) return { ok: false, error: scope.error.issues[0]?.message ?? GENERIC }
  const fields = nestingParametersSchema.safeParse(input)
  if (!fields.success) return { ok: false, error: fields.error.issues[0]?.message ?? GENERIC }

  try {
    const result = await nestingParametersService.saveForProject(
      session.user.id,
      scope.data.projectId,
      fields.data,
    )
    if (!result.ok) {
      logger.warn("nesting params save rejected", {
        event: "nesting_params_save_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: nestingParamsErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.detail(scope.data.projectId))
    logger.info("nesting params saved", {
      event: "nesting_params_saved",
      userId: session.user.id,
    })
    return { ok: true, parameters: result.value }
  } catch (error) {
    logger.error(
      "nesting params save failed",
      { event: "nesting_params_save_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown nesting params save error"),
    )
    return { ok: false, error: GENERIC }
  }
}
