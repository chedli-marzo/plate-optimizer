import {
  type Db,
  type DbError,
  type DetectedPart,
  err,
  fromPrismaError,
  ok,
  type Prisma,
  type Result,
} from "@/server/db"

import type { BoundingBox, Polygon } from "../domain/geometry"
import type { DetectedEntityKind, DetectedPartCandidate } from "../domain/parsed-drawing"

/**
 * Detected-part data access (FT-040 · R4) — one of the two repositories that own the `detectedPart`
 * Prisma delegate (ADR-012: SQL stays out of the service). **Dumb and business-rule agnostic**: each
 * function runs one query and maps Prisma failures to `DbError` via `fromPrismaError`, **never throwing
 * across its boundary**, and **never starts its own transaction** — the write methods compose into the
 * caller-owned `withTransaction` (`ParseService`).
 *
 * `DetectedPart` has no owner/`projectId` column (it's file-scoped); ownership is resolved by the
 * service through the project. `findByIdInProject` joins through the file so a foreign project sees
 * `null` (== `NOT_FOUND` in the service).
 *
 * **The Json↔value boundary lives here** (parent § Repositories): `polygon`/`boundingBox` are stored
 * as `Json` and re-typed to the R3 {@link Polygon}/{@link BoundingBox} domain types on read — the
 * service/UI never touch `Prisma.JsonValue`. No deep re-validation: this code wrote the rows from a
 * validated {@link DetectedPartCandidate}, so a structural cast is the trust boundary.
 *
 * **Curried on `Db`** so the same function runs against the singleton or a transaction client.
 */

/** The read contract — persistence-shaped view with geometry already typed. */
export interface DetectedPartView {
  readonly id: string
  readonly uploadedFileId: string
  readonly polygon: Polygon
  readonly boundingBox: BoundingBox
  readonly sourceEntityType: DetectedEntityKind
  readonly sourceEntityHandle: string
  readonly sourceEntityHandles: readonly string[]
  readonly createdAt: Date
}

/** Re-type a stored row to the domain view — the only place `Json` becomes `Polygon`/`BoundingBox`. */
const toView = (row: DetectedPart): DetectedPartView => ({
  id: row.id,
  uploadedFileId: row.uploadedFileId,
  polygon: row.polygon as unknown as Polygon,
  boundingBox: row.boundingBox as unknown as BoundingBox,
  sourceEntityType: row.sourceEntityType,
  sourceEntityHandle: row.sourceEntityHandle,
  sourceEntityHandles: row.sourceEntityHandles,
  createdAt: row.createdAt,
})

export const listByFile =
  (db: Db) =>
  async (input: { uploadedFileId: string }): Promise<Result<DetectedPartView[], DbError>> => {
    try {
      // SQL ORDER BY on the COLLATE "C" column (migration C1) — the single source of truth for
      // detected-part order (R4 § Ordering). No in-process sort.
      const rows = await db.detectedPart.findMany({
        where: { uploadedFileId: input.uploadedFileId },
        orderBy: { sourceEntityHandle: "asc" },
      })
      return ok(rows.map(toView))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findByIdInProject =
  (db: Db) =>
  async (input: {
    id: string
    projectId: string
  }): Promise<Result<DetectedPartView | null, DbError>> => {
    try {
      // Joins through the owning file so a foreign project is invisible (== NOT_FOUND in the service).
      const row = await db.detectedPart.findFirst({
        where: { id: input.id, uploadedFile: { projectId: input.projectId } },
      })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const deleteByFile =
  (db: Db) =>
  async (input: { uploadedFileId: string }): Promise<Result<number, DbError>> => {
    try {
      const { count } = await db.detectedPart.deleteMany({
        where: { uploadedFileId: input.uploadedFileId },
      })
      return ok(count)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const createMany =
  (db: Db) =>
  async (input: {
    uploadedFileId: string
    parts: readonly DetectedPartCandidate[]
  }): Promise<Result<number, DbError>> => {
    try {
      // Candidate → row: attach the file id, cast the value objects to Json, pass the entity kind
      // straight through (DetectedEntityKind mirrors the Prisma DetectedEntityType enum values).
      const { count } = await db.detectedPart.createMany({
        data: input.parts.map((p) => ({
          uploadedFileId: input.uploadedFileId,
          polygon: p.polygon as unknown as Prisma.InputJsonValue,
          boundingBox: p.boundingBox as unknown as Prisma.InputJsonValue,
          sourceEntityType: p.sourceEntityType,
          sourceEntityHandle: p.sourceEntityHandle,
          sourceEntityHandles: [...p.sourceEntityHandles],
        })),
      })
      return ok(count)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

export interface DetectedPartRepository {
  listByFile(input: { uploadedFileId: string }): Promise<Result<DetectedPartView[], DbError>>
  findByIdInProject(input: {
    id: string
    projectId: string
  }): Promise<Result<DetectedPartView | null, DbError>>
  deleteByFile(input: { uploadedFileId: string }): Promise<Result<number, DbError>>
  createMany(input: {
    uploadedFileId: string
    parts: readonly DetectedPartCandidate[]
  }): Promise<Result<number, DbError>>
}

/** Bind the curried functions to a concrete `Db` (singleton or transaction client). */
export const bindDetectedPartRepository = (db: Db): DetectedPartRepository => ({
  listByFile: listByFile(db),
  findByIdInProject: findByIdInProject(db),
  deleteByFile: deleteByFile(db),
  createMany: createMany(db),
})
