"use server"

import { revalidatePath } from "next/cache"

import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import { uploadErrorPresentation } from "@/modules/uploads/map-upload-error"
import type { UploadBatchResult } from "@/modules/uploads/services/upload.service"
import { projectIdParamSchema } from "@/modules/uploads/validators"
import { requireUser } from "@/server/auth/session"
import { uploadService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Upload dashboard Server Actions (FT-030 · R5 · C2). App-glue only, mirroring `projects/actions.ts`:
 * authenticate (`requireUser`), validate well-formedness (shared R3 `projectIdParamSchema`), delegate
 * to `uploadService`, revalidate the project detail. Business logic (ownership, per-file validation,
 * count) lives in the service — the action never sees a client-supplied user id, always the
 * **session** user. `error` values are i18n keys under the `uploads` namespace, resolved by the form
 * via `useTranslations`.
 *
 * The REST route (C1) is the canonical HTTP surface; these are the dashboard adapters over the
 * **same** service — no duplicated logic, no HTTP self-call.
 */

const GENERIC = "errors.generic"

export type UploadActionResult =
  | { readonly ok: true; readonly result: UploadBatchResult }
  | { readonly ok: false; readonly error: string }

export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export async function uploadFilesAction(
  projectId: string,
  formData: FormData,
): Promise<UploadActionResult> {
  // May redirect to /login when unauthenticated — intentionally outside the try/catch.
  const session = await requireUser()

  const parsed = projectIdParamSchema.safeParse({ projectId })
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC }

  // Ignore any non-File entries under `files`; map each real file to the service's input shape.
  const files = await Promise.all(
    formData
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File)
      .map(async (file) => ({
        filename: file.name,
        mimeType: file.type,
        bytes: new Uint8Array(await file.arrayBuffer()),
      })),
  )

  try {
    const result = await uploadService.upload(session.user.id, parsed.data.projectId, files)
    if (!result.ok) {
      logger.warn("upload rejected", { event: "upload_rejected", userId: session.user.id })
      return { ok: false, error: uploadErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.detail(parsed.data.projectId))
    logger.info("files uploaded", {
      event: "files_uploaded",
      userId: session.user.id,
      uploaded: result.value.uploaded.length,
      rejected: result.value.rejected.length,
    })
    return { ok: true, result: result.value }
  } catch (error) {
    logger.error(
      "upload failed",
      { event: "upload_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown upload error"),
    )
    return { ok: false, error: GENERIC }
  }
}

export async function deleteUploadedFileAction(
  projectId: string,
  fileId: string,
): Promise<ActionResult> {
  const session = await requireUser()

  const parsed = projectIdParamSchema.safeParse({ projectId })
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC }

  try {
    // A non-cuid/foreign fileId resolves to NOT_FOUND in the service (project-scoped lookup) — no
    // existence leak, so no separate well-formedness gate is needed for it here.
    const result = await uploadService.delete(session.user.id, parsed.data.projectId, fileId)
    if (!result.ok) {
      logger.warn("upload delete rejected", {
        event: "upload_delete_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: uploadErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.detail(parsed.data.projectId))
    logger.info("upload deleted", { event: "upload_deleted", userId: session.user.id })
    return { ok: true }
  } catch (error) {
    logger.error(
      "upload delete failed",
      { event: "upload_delete_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown upload delete error"),
    )
    return { ok: false, error: GENERIC }
  }
}
