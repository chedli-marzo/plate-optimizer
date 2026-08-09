import {
  type Db,
  type DbError,
  err,
  fromPrismaError,
  type NestingJob,
  type NestingJobStatus,
  type NestingMode,
  ok,
  type Prisma,
  type Result,
} from "@/server/db"

import type { RunSnapshot } from "../domain/run-snapshot"

/**
 * Nesting-job data access (FT-060 · R3) — the immutable result row (ADR-012). Same discipline as the
 * parts repositories: one query per function, `fromPrismaError` mapping, never throws, never starts its
 * own transaction, curried on `Db` (so {@link NestingService} can bind it to a `tx`). `NestingJob` is a
 * cascade-child of `Project`; ownership is resolved by the service through `ProjectService`, so this
 * repo is a plain read/insert — a foreign `projectId` simply matches `0` rows / `null`.
 *
 * The job is **write-once** (immutable history — a re-nest is a new row), so there is no `update`/`delete`
 * here. `snapshot` is re-typed `Json ↔ RunSnapshot` at this boundary — nothing above the repo touches
 * `Prisma.InputJsonValue`.
 */

export interface NestingJobView {
  readonly id: string
  readonly projectId: string
  readonly createdByUserId: string | null
  readonly mode: NestingMode
  readonly status: NestingJobStatus
  readonly snapshot: RunSnapshot
  readonly utilization: number | null // DONE ⇒ populated · FAILED ⇒ null (the service upholds the invariant)
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null
  readonly estimatedCost: number | null // null iff pricePerSheet unset, even on DONE
  readonly error: string | null // user-safe NestingError code token (FAILED only)
  readonly createdAt: Date
}

const toView = (row: NestingJob): NestingJobView => ({
  id: row.id,
  projectId: row.projectId,
  createdByUserId: row.createdByUserId,
  mode: row.mode,
  status: row.status,
  snapshot: row.snapshot as unknown as RunSnapshot,
  utilization: row.utilization,
  wastePercent: row.wastePercent,
  sheetsRequired: row.sheetsRequired,
  estimatedWeight: row.estimatedWeight,
  estimatedCost: row.estimatedCost,
  error: row.error,
  createdAt: row.createdAt,
})

export interface NestingJobCreate {
  readonly projectId: string
  readonly createdByUserId: string | null
  readonly mode: NestingMode
  readonly status: NestingJobStatus
  readonly snapshot: RunSnapshot
  readonly utilization: number | null
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null
  readonly estimatedCost: number | null
  readonly error: string | null
}

/** Unscoped read — the service owner-checks `job.projectId` through `ProjectService` (the parse pattern). */
export const findById =
  (db: Db) =>
  async (input: { id: string }): Promise<Result<NestingJobView | null, DbError>> => {
    try {
      const row = await db.nestingJob.findUnique({ where: { id: input.id } })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/** Newest-first — uses the `(projectId, createdAt DESC)` index (R1). Summaries only (no sheets). */
export const listByProject =
  (db: Db) =>
  async (input: { projectId: string }): Promise<Result<NestingJobView[], DbError>> => {
    try {
      const rows = await db.nestingJob.findMany({
        where: { projectId: input.projectId },
        orderBy: { createdAt: "desc" },
      })
      return ok(rows.map(toView))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const create =
  (db: Db) =>
  async (input: NestingJobCreate): Promise<Result<NestingJobView, DbError>> => {
    try {
      const row = await db.nestingJob.create({
        data: {
          projectId: input.projectId,
          createdByUserId: input.createdByUserId,
          mode: input.mode,
          status: input.status,
          snapshot: input.snapshot as unknown as Prisma.InputJsonValue,
          utilization: input.utilization,
          wastePercent: input.wastePercent,
          sheetsRequired: input.sheetsRequired,
          estimatedWeight: input.estimatedWeight,
          estimatedCost: input.estimatedCost,
          error: input.error,
        },
      })
      return ok(toView(row))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/**
 * Count a user's runs since `since` — the per-user monthly nesting-run quota (FT-100). Uses the
 * `(createdByUserId, createdAt)` index (R… FT-100). Counts every run attempt (DONE and FAILED alike),
 * since a FAILED run still consumed the work.
 */
export const countByUserSince =
  (db: Db) =>
  async (input: { userId: string; since: Date }): Promise<Result<number, DbError>> => {
    try {
      const total = await db.nestingJob.count({
        where: { createdByUserId: input.userId, createdAt: { gte: input.since } },
      })
      return ok(total)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

export interface NestingJobRepository {
  findById(input: { id: string }): Promise<Result<NestingJobView | null, DbError>>
  listByProject(input: { projectId: string }): Promise<Result<NestingJobView[], DbError>>
  create(input: NestingJobCreate): Promise<Result<NestingJobView, DbError>>
  countByUserSince(input: { userId: string; since: Date }): Promise<Result<number, DbError>>
}

export const bindNestingJobRepository = (db: Db): NestingJobRepository => ({
  findById: findById(db),
  listByProject: listByProject(db),
  create: create(db),
  countByUserSince: countByUserSince(db),
})
