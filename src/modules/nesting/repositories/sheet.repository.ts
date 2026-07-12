import {
  type Db,
  type DbError,
  err,
  fromPrismaError,
  ok,
  type Prisma,
  type Result,
  type Sheet,
} from "@/server/db"

import type { Placement } from "../domain/nesting-plan"

/**
 * Sheet data access (FT-060 · R3) — the produced sheets of a {@link NestingJob} (ADR-012). Same
 * discipline as the other repositories: `fromPrismaError` mapping, never throws, never starts its own
 * transaction, curried on `Db` (so the service can bind it to a `tx` and write the job + its sheets
 * atomically). `Sheet` is a cascade-child of `NestingJob`; it is job-scoped only (ownership is resolved
 * upstream, via the job's project).
 *
 * `placements` is re-typed `Json ↔ Placement[]` at this boundary — refs only (`{ partId, x, y, rotation }`);
 * geometry lives once on the job's `snapshot`, never here.
 */

export interface SheetView {
  readonly id: string
  readonly nestingJobId: string
  readonly index: number
  readonly placements: readonly Placement[]
  readonly utilization: number
}

const toView = (row: Sheet): SheetView => ({
  id: row.id,
  nestingJobId: row.nestingJobId,
  index: row.index,
  placements: row.placements as unknown as Placement[],
  utilization: row.utilization,
})

/** Bulk insert for a run (bound to the tx). Returns rows affected so the service can assert the count. */
export const createMany =
  (db: Db) =>
  async (input: {
    nestingJobId: string
    sheets: readonly { index: number; placements: readonly Placement[]; utilization: number }[]
  }): Promise<Result<number, DbError>> => {
    try {
      const { count } = await db.sheet.createMany({
        data: input.sheets.map((sheet) => ({
          nestingJobId: input.nestingJobId,
          index: sheet.index,
          placements: sheet.placements as unknown as Prisma.InputJsonValue,
          utilization: sheet.utilization,
        })),
      })
      return ok(count)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/** `index` ASC — uses the `(nestingJobId, index)` index (R1). */
export const listByJob =
  (db: Db) =>
  async (input: { nestingJobId: string }): Promise<Result<SheetView[], DbError>> => {
    try {
      const rows = await db.sheet.findMany({
        where: { nestingJobId: input.nestingJobId },
        orderBy: { index: "asc" },
      })
      return ok(rows.map(toView))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

export interface SheetRepository {
  createMany(input: {
    nestingJobId: string
    sheets: readonly { index: number; placements: readonly Placement[]; utilization: number }[]
  }): Promise<Result<number, DbError>>
  listByJob(input: { nestingJobId: string }): Promise<Result<SheetView[], DbError>>
}

export const bindSheetRepository = (db: Db): SheetRepository => ({
  createMany: createMany(db),
  listByJob: listByJob(db),
})
