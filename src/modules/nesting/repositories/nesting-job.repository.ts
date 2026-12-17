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

import { DEFAULT_NESTING_PARAMETERS } from "../constants/default-nesting-parameters"
import type { RunSnapshot } from "../domain/run-snapshot"
import { deriveJobCost } from "../metrics/derive-job-cost"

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
  readonly sheetStockId: string | null // FT-160 — chosen stock format (null = project-params fallback)
  readonly chosenPricePerSheet: number | null // FT-160 — winning format's snapshotted price (drives cost)
  readonly snapshot: RunSnapshot
  readonly utilization: number | null // DONE ⇒ populated · FAILED ⇒ null (the service upholds the invariant)
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null // parts weight (display)
  readonly stockWeight: number | null // consumed-sheets weight (PER_KG cost basis)
  readonly error: string | null // user-safe NestingError code token (FAILED only)
  readonly createdAt: Date
}

const toView = (row: NestingJob): NestingJobView => ({
  id: row.id,
  projectId: row.projectId,
  createdByUserId: row.createdByUserId,
  mode: row.mode,
  status: row.status,
  sheetStockId: row.sheetStockId,
  chosenPricePerSheet: row.chosenPricePerSheet,
  snapshot: row.snapshot as unknown as RunSnapshot,
  utilization: row.utilization,
  wastePercent: row.wastePercent,
  sheetsRequired: row.sheetsRequired,
  estimatedWeight: row.estimatedWeight,
  stockWeight: row.stockWeight,
  error: row.error,
  createdAt: row.createdAt,
})

/**
 * One completed-nesting row for the Reports index — the latest DONE job per project the user owns, with
 * the project name joined in. Lean projection (no snapshot/geometry): just what a report list row shows
 * plus the `jobId` used to build the `/api/reports/[jobId]` link.
 */
export interface CompletedNestingSummary {
  readonly jobId: string
  readonly projectId: string
  readonly projectName: string
  readonly createdAt: Date
  readonly sheetsRequired: number | null
  readonly utilization: number | null
  readonly estimatedWeight: number | null
  readonly estimatedCost: number | null
}

export interface NestingJobCreate {
  readonly projectId: string
  readonly createdByUserId: string | null
  readonly mode: NestingMode
  readonly status: NestingJobStatus
  readonly sheetStockId: string | null // FT-160 — chosen stock format (null = project-params fallback)
  readonly chosenPricePerSheet: number | null // FT-160 — winning format's snapshotted price (null = fallback)
  readonly snapshot: RunSnapshot
  readonly utilization: number | null
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null
  readonly stockWeight: number | null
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
          sheetStockId: input.sheetStockId,
          chosenPricePerSheet: input.chosenPricePerSheet,
          snapshot: input.snapshot as unknown as Prisma.InputJsonValue,
          utilization: input.utilization,
          wastePercent: input.wastePercent,
          sheetsRequired: input.sheetsRequired,
          estimatedWeight: input.estimatedWeight,
          stockWeight: input.stockWeight,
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

/**
 * The Reports index feed: the latest DONE job for each of the user's (non-deleted) projects, newest
 * first. Ownership is enforced in the query itself (`project.userId`), so no per-row owner check is
 * needed. `distinct: ["projectId"]` with a `projectId`-then-`createdAt DESC` order keeps exactly the most
 * recent completed job per project; the result is then re-sorted by `createdAt` for display. `NestingJob`
 * has no `userId` of its own (only the nullable audit `createdByUserId`), so scoping goes through the
 * project relation.
 *
 * Cost is **derived** here from the immutable physical result (sheets/weight) + the project's CURRENT
 * pricing (joined via `project.nestingParameters`), so an edited price is reflected without re-nesting.
 * A project with no saved parameters row prices as the app default (PER_SHEET, no rate → "not computed").
 */
export const listLatestDoneByUser =
  (db: Db) =>
  async (input: { userId: string }): Promise<Result<CompletedNestingSummary[], DbError>> => {
    try {
      const rows = await db.nestingJob.findMany({
        where: { status: "DONE", project: { userId: input.userId, deletedAt: null } },
        orderBy: [{ projectId: "asc" }, { createdAt: "desc" }],
        distinct: ["projectId"],
        select: {
          id: true,
          projectId: true,
          createdAt: true,
          sheetsRequired: true,
          utilization: true,
          estimatedWeight: true,
          stockWeight: true,
          sheetStockId: true,
          chosenPricePerSheet: true,
          project: {
            select: {
              name: true,
              nestingParameters: {
                select: { pricingMode: true, pricePerSheet: true, pricePerKg: true },
              },
            },
          },
        },
      })
      const summaries = rows
        .map((row) => {
          const pricing = row.project.nestingParameters ?? DEFAULT_NESTING_PARAMETERS
          return {
            jobId: row.id,
            projectId: row.projectId,
            projectName: row.project.name,
            createdAt: row.createdAt,
            sheetsRequired: row.sheetsRequired,
            utilization: row.utilization,
            estimatedWeight: row.estimatedWeight,
            // FT-160 — a stock-format job prices from its snapshotted price; a fallback job from the
            // project's current pricing (see deriveJobCost).
            estimatedCost: deriveJobCost({
              sheetStockId: row.sheetStockId,
              chosenPricePerSheet: row.chosenPricePerSheet,
              sheetsRequired: row.sheetsRequired ?? 0,
              stockWeight: row.stockWeight ?? 0,
              projectPricing: pricing,
            }),
          }
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      return ok(summaries)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

export interface NestingJobRepository {
  findById(input: { id: string }): Promise<Result<NestingJobView | null, DbError>>
  listByProject(input: { projectId: string }): Promise<Result<NestingJobView[], DbError>>
  listLatestDoneByUser(input: {
    userId: string
  }): Promise<Result<CompletedNestingSummary[], DbError>>
  create(input: NestingJobCreate): Promise<Result<NestingJobView, DbError>>
  countByUserSince(input: { userId: string; since: Date }): Promise<Result<number, DbError>>
}

export const bindNestingJobRepository = (db: Db): NestingJobRepository => ({
  findById: findById(db),
  listByProject: listByProject(db),
  listLatestDoneByUser: listLatestDoneByUser(db),
  create: create(db),
  countByUserSince: countByUserSince(db),
})
