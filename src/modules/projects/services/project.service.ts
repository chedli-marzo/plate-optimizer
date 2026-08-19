import "server-only"

import { err, ok, type Result } from "@/server/result"
import type { DbError, DbErrorCode, Project, ProjectStatus } from "@/server/db"

import { canArchive, canDelete, canRestore, canTransition } from "../domain/project-status"
import type { ListQuery } from "../domain/project.types"
import type {
  CursorError,
  FindManyResult,
  ProjectRepository,
} from "../repositories/project.repository"

/**
 * Project service (FT-020 · R2) — the business layer over {@link ProjectRepository}.
 *
 * **Owns authorization and the state machine; the repository owns none of it.** Every
 * method takes `userId` from the caller's *session* (never a client-supplied value) and
 * the repo scopes each query/write by it. Absence — **missing or foreign** — collapses
 * uniformly to `NOT_FOUND`: a `null` read or a `0` rows-affected write. No 403, no
 * existence leak, no separate `assertOwnership`, no read-then-write TOCTOU on ownership.
 *
 * **`advanceStatus` is the only status writer** (architectural invariant): FT-030/040/
 * 060/080 route every status change through it, never a raw `updateStatus`.
 *
 * A factory injecting the repo **port** + a `now` clock, so it is framework-independent
 * (no `next/headers`) and unit-tested with a mock repo + fixed clock. The real wiring
 * lives in `src/server/di.ts`. The repo's `Result<_, DbError>` is unwrapped and re-mapped
 * to `Result<_, ProjectError>` **immediately at each call — never nested**.
 */

export type ProjectErrorCode =
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "INVALID_LIFECYCLE"
  | "INVALID_CURSOR"
  | "CONFLICT"
  | "QUOTA_EXCEEDED"
  | "INTERNAL"

/**
 * The plan-quota check for creating a project (FT-100). Injected at DI (the billing `UsageLimitService`
 * satisfies it structurally); `modules/projects` never imports `modules/billing`. Optional on the
 * factory so unit tests + any non-quota caller build the service without it (absence = no cap).
 */
export interface ProjectQuotaPort {
  checkProjectQuota(userId: string, currentCount: number): Promise<Result<void, "QUOTA_EXCEEDED">>
}

export interface ProjectError {
  readonly code: ProjectErrorCode
  /** Original cause for server-side logging only — never sent to a client. */
  readonly cause?: unknown
}

const projectError = (code: ProjectErrorCode, cause?: unknown): ProjectError => ({ code, cause })

/** Normalize a repo `DbError` to a `ProjectError` (infra codes collapse to INTERNAL). */
const DB_TO_PROJECT: Record<DbErrorCode, ProjectErrorCode> = {
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  CONNECTION: "INTERNAL",
  UNKNOWN: "INTERNAL",
}
const mapDbError = (e: DbError): ProjectError => projectError(DB_TO_PROJECT[e.code], e.cause)

/** `findMany` can also fail on a malformed cursor — client input, mapped to `INVALID_CURSOR`. */
const mapListError = (e: DbError | CursorError): ProjectError =>
  e.code === "INVALID_CURSOR" ? projectError("INVALID_CURSOR", e) : mapDbError(e)

/**
 * Mutations resolve to `void` on success — the write itself is the outcome. The R4/R5
 * layer refetches for display rather than paying a re-read on every write here (one query
 * per action, not two).
 */
export interface ProjectService {
  create(userId: string, input: { name: string }): Promise<Result<Project, ProjectError>>
  get(userId: string, id: string): Promise<Result<Project, ProjectError>>
  list(userId: string, query: ListQuery): Promise<Result<FindManyResult, ProjectError>>
  rename(userId: string, id: string, name: string): Promise<Result<void, ProjectError>>
  archive(userId: string, id: string): Promise<Result<void, ProjectError>>
  restore(userId: string, id: string): Promise<Result<void, ProjectError>>
  delete(userId: string, id: string): Promise<Result<void, ProjectError>>
  advanceStatus(userId: string, id: string, to: ProjectStatus): Promise<Result<void, ProjectError>>
}

export function createProjectService({
  repo,
  now,
  usageLimits,
}: {
  repo: ProjectRepository
  now: () => Date
  usageLimits?: ProjectQuotaPort
}): ProjectService {
  /**
   * Owner-scoped fetch shared by `get` and every guarded mutation. Maps a `null` (missing
   * or foreign) to `NOT_FOUND`, so the entity — and the ownership check — exists exactly
   * once. A soft-deleted row reads as `null` (the repo scopes `deletedAt: null`).
   */
  const getOwned = async (userId: string, id: string): Promise<Result<Project, ProjectError>> => {
    const found = await repo.findById({ id, userId })
    if (!found.ok) return err(mapDbError(found.error))
    if (found.value === null) return err(projectError("NOT_FOUND"))
    return ok(found.value)
  }

  /** Map an owner-scoped write: DbError → normalized; `0` rows → NOT_FOUND (lost the race). */
  const toWriteResult = (res: Result<number, DbError>): Result<void, ProjectError> => {
    if (!res.ok) return err(mapDbError(res.error))
    if (res.value === 0) return err(projectError("NOT_FOUND"))
    return ok(undefined)
  }

  return {
    async create(userId, { name }) {
      // FT-100 — enforce the plan's project cap before writing (Free = 3). The count + check run only
      // when a quota port is wired (DI); a foreign/unmetered build skips straight to the create.
      if (usageLimits) {
        const counted = await repo.count({ userId })
        if (!counted.ok) return err(mapDbError(counted.error))
        const allowed = await usageLimits.checkProjectQuota(userId, counted.value)
        if (!allowed.ok) return err(projectError("QUOTA_EXCEEDED"))
      }

      const res = await repo.create({ userId, name })
      if (!res.ok) return err(mapDbError(res.error))
      return ok(res.value)
    },

    get(userId, id) {
      return getOwned(userId, id)
    },

    async list(userId, query) {
      const res = await repo.findMany({
        userId,
        filter: query.filter,
        cursor: query.cursor,
        limit: query.limit,
      })
      if (!res.ok) return err(mapListError(res.error))
      return ok(res.value)
    },

    async rename(userId, id, name) {
      const found = await getOwned(userId, id)
      if (!found.ok) return found
      return toWriteResult(await repo.rename({ id, userId, name }))
    },

    async archive(userId, id) {
      const found = await getOwned(userId, id)
      if (!found.ok) return found
      if (!canArchive(found.value)) return err(projectError("INVALID_LIFECYCLE"))
      return toWriteResult(await repo.archive({ id, userId, archivedAt: now() }))
    },

    async restore(userId, id) {
      const found = await getOwned(userId, id)
      if (!found.ok) return found
      if (!canRestore(found.value)) return err(projectError("INVALID_LIFECYCLE"))
      return toWriteResult(await repo.restore({ id, userId }))
    },

    async delete(userId, id) {
      const found = await getOwned(userId, id)
      if (!found.ok) return found
      if (!canDelete(found.value)) return err(projectError("INVALID_LIFECYCLE"))
      return toWriteResult(await repo.delete({ id, userId, deletedAt: now() }))
    },

    // The ONLY status writer. Guards forward-only transitions before writing.
    async advanceStatus(userId, id, to) {
      const found = await getOwned(userId, id)
      if (!found.ok) return found
      if (!canTransition(found.value.status, to)) return err(projectError("INVALID_TRANSITION"))
      return toWriteResult(await repo.updateStatus({ id, userId, status: to }))
    },
  }
}
