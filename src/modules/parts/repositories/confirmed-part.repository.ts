import {
  type ConfirmedPart,
  type Db,
  type DbError,
  err,
  fromPrismaError,
  ok,
  type Prisma,
  type Result,
} from "@/server/db"

import type { BoundingBox, Polygon } from "../domain/geometry"

/**
 * Confirmed-part data access (FT-040 · R4) — the second part repository (ADR-012). Same discipline as
 * {@link DetectedPartRepository}: one query per function, `fromPrismaError` mapping, never throws,
 * never starts its own transaction, curried on `Db`.
 *
 * `ConfirmedPart` **has** a `projectId` column (a user-owned geometry snapshot, cascade-child of
 * `Project`), so every method is directly **project-scoped** — no join. Ownership itself is resolved
 * by the service through `ProjectService`; a foreign `projectId` simply matches `0` rows / `null`
 * (== `NOT_FOUND`, non-enumerating). `polygon`/`boundingBox` re-typed at this boundary (Json↔value).
 */

export interface ConfirmedPartView {
  readonly id: string
  readonly projectId: string
  readonly originDetectedHandle: string | null
  readonly polygon: Polygon
  readonly boundingBox: BoundingBox
  readonly quantity: number
  readonly thickness: number
  readonly material: string
  readonly rotation: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

const toView = (row: ConfirmedPart): ConfirmedPartView => ({
  id: row.id,
  projectId: row.projectId,
  originDetectedHandle: row.originDetectedHandle,
  polygon: row.polygon as unknown as Polygon,
  boundingBox: row.boundingBox as unknown as BoundingBox,
  quantity: row.quantity,
  thickness: row.thickness,
  material: row.material,
  rotation: row.rotation,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})

export const create =
  (db: Db) =>
  async (input: {
    projectId: string
    originDetectedHandle: string | null
    polygon: Polygon
    boundingBox: BoundingBox
    quantity: number
    thickness: number
    material: string
    rotation: number
  }): Promise<Result<ConfirmedPartView, DbError>> => {
    try {
      const row = await db.confirmedPart.create({
        data: {
          projectId: input.projectId,
          originDetectedHandle: input.originDetectedHandle,
          polygon: input.polygon as unknown as Prisma.InputJsonValue,
          boundingBox: input.boundingBox as unknown as Prisma.InputJsonValue,
          quantity: input.quantity,
          thickness: input.thickness,
          material: input.material,
          rotation: input.rotation,
        },
      })
      return ok(toView(row))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const listByProject =
  (db: Db) =>
  async (input: { projectId: string }): Promise<Result<ConfirmedPartView[], DbError>> => {
    try {
      const rows = await db.confirmedPart.findMany({
        where: { projectId: input.projectId },
        orderBy: { createdAt: "desc" }, // matches the (projectId, createdAt DESC) index (R1)
      })
      return ok(rows.map(toView))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const countByProject =
  (db: Db) =>
  async (input: { projectId: string }): Promise<Result<number, DbError>> => {
    try {
      const count = await db.confirmedPart.count({ where: { projectId: input.projectId } })
      return ok(count)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findByIdInProject =
  (db: Db) =>
  async (input: {
    id: string
    projectId: string
  }): Promise<Result<ConfirmedPartView | null, DbError>> => {
    try {
      const row = await db.confirmedPart.findFirst({
        where: { id: input.id, projectId: input.projectId },
      })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/** Project-scoped writes return rows affected so the service maps `0 → NOT_FOUND` (missing == foreign). */
const affected = async (op: Promise<{ count: number }>): Promise<Result<number, DbError>> => {
  try {
    const { count } = await op
    return ok(count)
  } catch (error) {
    return err(fromPrismaError(error))
  }
}

export const update =
  (db: Db) =>
  (input: {
    id: string
    projectId: string
    data: { quantity: number; thickness: number; material: string; rotation: number }
  }): Promise<Result<number, DbError>> =>
    affected(
      db.confirmedPart.updateMany({
        where: { id: input.id, projectId: input.projectId },
        data: input.data,
      }),
    )

export const remove =
  (db: Db) =>
  (input: { id: string; projectId: string }): Promise<Result<number, DbError>> =>
    affected(db.confirmedPart.deleteMany({ where: { id: input.id, projectId: input.projectId } }))

// ─── Port ────────────────────────────────────────────────────────────────────

export interface ConfirmedPartRepository {
  create(input: {
    projectId: string
    originDetectedHandle: string | null
    polygon: Polygon
    boundingBox: BoundingBox
    quantity: number
    thickness: number
    material: string
    rotation: number
  }): Promise<Result<ConfirmedPartView, DbError>>
  listByProject(input: { projectId: string }): Promise<Result<ConfirmedPartView[], DbError>>
  countByProject(input: { projectId: string }): Promise<Result<number, DbError>>
  findByIdInProject(input: {
    id: string
    projectId: string
  }): Promise<Result<ConfirmedPartView | null, DbError>>
  update(input: {
    id: string
    projectId: string
    data: { quantity: number; thickness: number; material: string; rotation: number }
  }): Promise<Result<number, DbError>>
  delete(input: { id: string; projectId: string }): Promise<Result<number, DbError>>
}

/** `delete` is `remove` internally (reserved-word-safe) but `delete` on the port for a natural call site. */
export const bindConfirmedPartRepository = (db: Db): ConfirmedPartRepository => ({
  create: create(db),
  listByProject: listByProject(db),
  countByProject: countByProject(db),
  findByIdInProject: findByIdInProject(db),
  update: update(db),
  delete: remove(db),
})
