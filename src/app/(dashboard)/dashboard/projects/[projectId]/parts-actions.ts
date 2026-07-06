"use server"

import { revalidatePath } from "next/cache"

import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import type { ParseWarning } from "@/modules/parts/domain/parsed-drawing"
import { partErrorPresentation } from "@/modules/parts/map-part-error"
import type { DetectedPartView } from "@/modules/parts/services/parse.service"
import type { ConfirmPartFields } from "@/modules/parts/validators"
import {
  confirmedPartRefSchema,
  confirmPartFieldsSchema,
  confirmPartParamsSchema,
  parseActionSchema,
} from "@/modules/parts/validators"
import { requireUser } from "@/server/auth/session"
import { parseService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Parts dashboard Server Actions (FT-040 · R5 · C3). App-glue only, mirroring `upload-actions.ts` /
 * `projects/actions.ts`: authenticate (`requireUser`), validate well-formedness (shared R4/R5 Zod),
 * delegate to `parseService`, revalidate the project detail. Business logic (ownership, the parse lock,
 * the atomic persist, the geometry copy) lives in the service — the action never sees a client user id,
 * always the **session** user.
 *
 * Two key families, never mixed (the `projects` precedent): a **Zod** failure returns the failing
 * issue's message (a `validation.*` key, field-level for the R6 form); a service **`PartError`**
 * returns `partErrorPresentation[code].key` (an `errors.*` key). The REST routes (C2) are the canonical
 * HTTP surface; these actions are the dashboard adapters over the **same** `parseService` — no
 * duplicated logic, no HTTP self-call.
 */

const GENERIC = "errors.generic"

export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export type ParseActionResult =
  | { readonly ok: true; readonly detected: DetectedPartView[]; readonly warnings: ParseWarning[] }
  | { readonly ok: false; readonly error: string }

export type ConfirmActionResult =
  { readonly ok: true; readonly id: string } | { readonly ok: false; readonly error: string }

/**
 * Parse / re-parse a file. `projectId` is used only for `revalidatePath` — the service derives the
 * file's real project from `fileId` and owner-checks it independently.
 */
export async function parseAction(input: {
  projectId: string
  fileId: string
}): Promise<ParseActionResult> {
  // May redirect to /login when unauthenticated — intentionally outside the try/catch.
  const session = await requireUser()

  const parsed = parseActionSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC }

  try {
    const result = await parseService.parse(session.user.id, parsed.data.fileId)
    if (!result.ok) {
      logger.warn("parse rejected", { event: "parse_rejected", userId: session.user.id })
      return { ok: false, error: partErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.detail(parsed.data.projectId))
    logger.info("file parsed", {
      event: "file_parsed",
      userId: session.user.id,
      detected: result.value.detected.length,
      warnings: result.value.warnings.length,
    })
    return { ok: true, detected: result.value.detected, warnings: result.value.warnings }
  } catch (error) {
    logger.error(
      "parse failed",
      { event: "parse_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown parse error"),
    )
    return { ok: false, error: GENERIC }
  }
}

/** Confirm a detected part into a `ConfirmedPart` (geometry copied server-side; fields validated). */
export async function confirmPartAction(
  input: { projectId: string; detectedPartId: string } & ConfirmPartFields,
): Promise<ConfirmActionResult> {
  const session = await requireUser()

  const params = confirmPartParamsSchema.safeParse(input)
  if (!params.success) return { ok: false, error: params.error.issues[0]?.message ?? GENERIC }
  const fields = confirmPartFieldsSchema.safeParse(input)
  if (!fields.success) return { ok: false, error: fields.error.issues[0]?.message ?? GENERIC }

  try {
    const result = await parseService.confirmPart(
      session.user.id,
      params.data.projectId,
      params.data.detectedPartId,
      fields.data,
    )
    if (!result.ok) {
      logger.warn("confirm rejected", { event: "part_confirm_rejected", userId: session.user.id })
      return { ok: false, error: partErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.detail(params.data.projectId))
    logger.info("part confirmed", { event: "part_confirmed", userId: session.user.id })
    return { ok: true, id: result.value.id }
  } catch (error) {
    logger.error(
      "confirm failed",
      { event: "part_confirm_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown confirm error"),
    )
    return { ok: false, error: GENERIC }
  }
}

/** Edit a confirmed part's manufacturing fields (geometry is never editable). */
export async function updateConfirmedPartAction(
  input: { projectId: string; id: string } & ConfirmPartFields,
): Promise<ActionResult> {
  const session = await requireUser()

  const ref = confirmedPartRefSchema.safeParse(input)
  if (!ref.success) return { ok: false, error: ref.error.issues[0]?.message ?? GENERIC }
  const fields = confirmPartFieldsSchema.safeParse(input)
  if (!fields.success) return { ok: false, error: fields.error.issues[0]?.message ?? GENERIC }

  return runMutation(session.user.id, "update", ref.data.projectId, () =>
    parseService.updateConfirmedPart(session.user.id, ref.data.projectId, ref.data.id, fields.data),
  )
}

/** Delete a confirmed part. */
export async function deleteConfirmedPartAction(input: {
  projectId: string
  id: string
}): Promise<ActionResult> {
  const session = await requireUser()

  const ref = confirmedPartRefSchema.safeParse(input)
  if (!ref.success) return { ok: false, error: ref.error.issues[0]?.message ?? GENERIC }

  return runMutation(session.user.id, "delete", ref.data.projectId, () =>
    parseService.deleteConfirmedPart(session.user.id, ref.data.projectId, ref.data.id),
  )
}

/**
 * Shared tail for the void-returning confirmed-part mutations: call the service, map a `PartError` to
 * its `errors.*` key, revalidate the project detail on success, and turn an unexpected throw into
 * `errors.generic`.
 */
async function runMutation(
  userId: string,
  op: string,
  projectId: string,
  call: () => Promise<Awaited<ReturnType<typeof parseService.updateConfirmedPart>>>,
): Promise<ActionResult> {
  try {
    const result = await call()
    if (!result.ok) {
      logger.warn(`part ${op} rejected`, { event: `part_${op}_rejected`, userId })
      return { ok: false, error: partErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.detail(projectId))
    logger.info(`part ${op}`, { event: `part_${op}`, userId })
    return { ok: true }
  } catch (error) {
    logger.error(
      `part ${op} failed`,
      { event: `part_${op}_failed`, userId },
      error instanceof Error ? error : new Error(`unknown part ${op} error`),
    )
    return { ok: false, error: GENERIC }
  }
}
