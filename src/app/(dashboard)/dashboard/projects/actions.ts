"use server"

import { revalidatePath } from "next/cache"

import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import type { ProjectFilter } from "@/modules/projects/domain/project.types"
import { projectErrorPresentation } from "@/modules/projects/map-project-error"
import { projectValidators } from "@/modules/projects/validators"
import { requireUser } from "@/server/auth/session"
import type { Project } from "@/server/db"
import { projectService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Project dashboard Server Actions (FT-020 · R4). App-glue only: authenticate
 * (`requireUser`), validate (shared R3 Zod), delegate to `projectService`, revalidate the
 * list. Business logic + the ownership policy live in the service — the action never sees
 * a client-supplied user id, always the **session** user. `error` values are i18n keys
 * relative to the `projects` namespace, resolved by the form via `useTranslations`.
 *
 * The REST routes (R4) are the canonical HTTP surface; these actions are the dashboard
 * adapters over the **same** service — no duplicated logic, no HTTP self-call.
 */

export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export type CreateProjectResult =
  { readonly ok: true; readonly id: string } | { readonly ok: false; readonly error: string }

const GENERIC = "errors.generic"

export async function createProjectAction(input: { name: string }): Promise<CreateProjectResult> {
  // May redirect to /login when unauthenticated — intentionally outside the try/catch.
  const session = await requireUser()

  const parsed = projectValidators.create.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC }

  try {
    const result = await projectService.create(session.user.id, { name: parsed.data.name })
    if (!result.ok) {
      logger.warn("project create rejected", {
        event: "project_create_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: projectErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.list)
    logger.info("project created", { event: "project_created", userId: session.user.id })
    return { ok: true, id: result.value.id }
  } catch (error) {
    logger.error(
      "project create failed",
      { event: "project_create_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown project create error"),
    )
    return { ok: false, error: GENERIC }
  }
}

export type LoadMoreProjectsResult =
  | { readonly ok: true; readonly items: Project[]; readonly nextCursor: string | null }
  | { readonly ok: false; readonly error: string }

/**
 * Incremental read for the list's "Load more" — a Server Action, **not** a client fetch of
 * the app's own `GET /api/projects` (that would route in-process back out through HTTP).
 * Same `requireUser` / validation / `projectErrorPresentation` / DI as every mutation.
 */
export async function loadMoreProjectsAction(input: {
  filter: ProjectFilter
  cursor: string
  limit?: number
}): Promise<LoadMoreProjectsResult> {
  const session = await requireUser()

  const parsed = projectValidators.listQuery.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? GENERIC }

  try {
    const result = await projectService.list(session.user.id, parsed.data)
    if (!result.ok) {
      logger.warn("project load-more rejected", {
        event: "project_load_more_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: projectErrorPresentation[result.error.code].key }
    }
    return { ok: true, items: result.value.items, nextCursor: result.value.nextCursor }
  } catch (error) {
    logger.error(
      "project load-more failed",
      { event: "project_load_more_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown project load-more error"),
    )
    return { ok: false, error: GENERIC }
  }
}

export async function renameProjectAction(input: {
  id: string
  name: string
}): Promise<ActionResult> {
  const session = await requireUser()

  const id = projectValidators.idParam.safeParse({ id: input.id })
  if (!id.success) return { ok: false, error: id.error.issues[0]?.message ?? GENERIC }
  const name = projectValidators.rename.safeParse({ name: input.name })
  if (!name.success) return { ok: false, error: name.error.issues[0]?.message ?? GENERIC }

  return runMutation(
    session.user.id,
    "rename",
    () => projectService.rename(session.user.id, id.data.id, name.data.name),
    id.data.id,
  )
}

export async function archiveProjectAction(input: { id: string }): Promise<ActionResult> {
  const session = await requireUser()

  const id = projectValidators.idParam.safeParse(input)
  if (!id.success) return { ok: false, error: id.error.issues[0]?.message ?? GENERIC }

  return runMutation(
    session.user.id,
    "archive",
    () => projectService.archive(session.user.id, id.data.id),
    id.data.id,
  )
}

export async function restoreProjectAction(input: { id: string }): Promise<ActionResult> {
  const session = await requireUser()

  const id = projectValidators.idParam.safeParse(input)
  if (!id.success) return { ok: false, error: id.error.issues[0]?.message ?? GENERIC }

  return runMutation(
    session.user.id,
    "restore",
    () => projectService.restore(session.user.id, id.data.id),
    id.data.id,
  )
}

export async function deleteProjectAction(input: { id: string }): Promise<ActionResult> {
  const session = await requireUser()

  const id = projectValidators.idParam.safeParse(input)
  if (!id.success) return { ok: false, error: id.error.issues[0]?.message ?? GENERIC }

  return runMutation(session.user.id, "delete", () =>
    projectService.delete(session.user.id, id.data.id),
  )
}

/**
 * Shared tail for the void-returning lifecycle mutations: call the service, map an error to
 * its i18n key, revalidate on success, and turn an unexpected throw into `generic`.
 * `advanceStatus` is intentionally absent — later workflow features drive it via the service.
 *
 * `detailId` — when set (rename/archive/restore), the project's own detail segment is
 * revalidated too, so the overview page (R6) re-renders fresh on the action response and the
 * client never needs `router.refresh()`. Delete omits it: the caller navigates away from a
 * now-gone project rather than refresh into a `notFound()`.
 */
async function runMutation(
  userId: string,
  op: string,
  call: () => Promise<Awaited<ReturnType<typeof projectService.rename>>>,
  detailId?: string,
): Promise<ActionResult> {
  try {
    const result = await call()
    if (!result.ok) {
      logger.warn(`project ${op} rejected`, { event: `project_${op}_rejected`, userId })
      return { ok: false, error: projectErrorPresentation[result.error.code].key }
    }

    revalidatePath(PROJECT_ROUTES.list)
    if (detailId) revalidatePath(PROJECT_ROUTES.detail(detailId))
    logger.info(`project ${op}`, { event: `project_${op}`, userId })
    return { ok: true }
  } catch (error) {
    logger.error(
      `project ${op} failed`,
      { event: `project_${op}_failed`, userId },
      error instanceof Error ? error : new Error(`unknown project ${op} error`),
    )
    return { ok: false, error: GENERIC }
  }
}
