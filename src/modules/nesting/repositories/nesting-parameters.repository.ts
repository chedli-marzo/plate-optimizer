import {
  type Db,
  type DbError,
  err,
  fromPrismaError,
  type NestingParameters,
  ok,
  type Result,
} from "@/server/db"

import type { NestingParametersValues } from "../constants/default-nesting-parameters"

/**
 * Nesting-parameters data access (FT-050 · R2) — the one row per project (ADR-012). Same discipline as
 * the parts repositories: one query per function, `fromPrismaError` mapping, never throws, never starts
 * its own transaction, curried on `Db`. Unlike the parts repos there is **no `Json` re-typing** (every
 * column is a scalar), so `toView` is a near-identity map; and there is a single unique row per project
 * (`@@unique(projectId)`, R1), so `upsert` — not `create` + `update` — is the write.
 *
 * Ownership is resolved by the service through `ProjectService`; this repo is project-scoped only.
 */

export interface NestingParametersView {
  readonly id: string
  readonly projectId: string
  readonly sheetWidth: number
  readonly sheetHeight: number
  readonly sheetThickness: number
  readonly material: string | null
  readonly pricingMode: NestingParameters["pricingMode"]
  readonly pricePerSheet: number | null
  readonly pricePerKg: number | null
  readonly materialDensity: number
  readonly kerf: number
  readonly minSpacing: number
  readonly edgeMargin: number
  readonly rotationMode: NestingParameters["rotationMode"]
  readonly createdAt: Date
  readonly updatedAt: Date
}

const toView = (row: NestingParameters): NestingParametersView => ({
  id: row.id,
  projectId: row.projectId,
  sheetWidth: row.sheetWidth,
  sheetHeight: row.sheetHeight,
  sheetThickness: row.sheetThickness,
  material: row.material,
  pricingMode: row.pricingMode,
  pricePerSheet: row.pricePerSheet,
  pricePerKg: row.pricePerKg,
  materialDensity: row.materialDensity,
  kerf: row.kerf,
  minSpacing: row.minSpacing,
  edgeMargin: row.edgeMargin,
  rotationMode: row.rotationMode,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})

export const findByProject =
  (db: Db) =>
  async (input: { projectId: string }): Promise<Result<NestingParametersView | null, DbError>> => {
    try {
      const row = await db.nestingParameters.findUnique({ where: { projectId: input.projectId } })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const upsert =
  (db: Db) =>
  async (input: {
    projectId: string
    data: NestingParametersValues
  }): Promise<Result<NestingParametersView, DbError>> => {
    try {
      const row = await db.nestingParameters.upsert({
        where: { projectId: input.projectId },
        create: { projectId: input.projectId, ...input.data },
        update: input.data,
      })
      return ok(toView(row))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

export interface NestingParametersRepository {
  findByProject(input: {
    projectId: string
  }): Promise<Result<NestingParametersView | null, DbError>>
  upsert(input: {
    projectId: string
    data: NestingParametersValues
  }): Promise<Result<NestingParametersView, DbError>>
}

export const bindNestingParametersRepository = (db: Db): NestingParametersRepository => ({
  findByProject: findByProject(db),
  upsert: upsert(db),
})
