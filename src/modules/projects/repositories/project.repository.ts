import {
  type Db,
  type DbError,
  err,
  fromPrismaError,
  ok,
  type Project,
  type ProjectStatus,
  type Result,
} from "@/server/db"

import type { ListQuery, ProjectFilter } from "../domain/project.types"

/**
 * Project data access (FT-020 · R2). The **only** code that touches the `project`
 * Prisma delegate — the layer boundary that keeps SQL out of the service (ADR-012).
 *
 * **Dumb and business-rule agnostic.** Each function runs one query and maps Prisma
 * failures to `DbError` via `fromPrismaError` — it **never throws across its boundary**.
 * Single-entity methods are *owner-scoped* (`where: { id, userId }`): ownership is part
 * of the query, not a policy the repo decides. `ProjectService` (Commit 3) owns the
 * policy by interpreting a `null` read / `0` rows-affected as `NOT_FOUND`.
 *
 * **Curried on `Db`** (`create(db)(input)`), so the same function runs against the
 * singleton or a transaction client — `withTransaction((tx) => create(tx)(input))` needs
 * no transactional variant. `bindProjectRepository(db)` produces the `ProjectRepository`
 * port the service depends on.
 */

/** A list query plus the owner scope. The public shape (`ListQuery`) lives in the domain. */
export interface FindManyInput extends ListQuery {
  readonly userId: string
}

export interface FindManyResult {
  readonly items: Project[]
  readonly nextCursor: string | null
}

/**
 * A malformed/tampered cursor is **bad client input, not a DB fault** — anyone can edit
 * `?cursor=…`. It is kept distinct from `DbError` so the service maps it to
 * `INVALID_CURSOR` (→ HTTP 400 in R4), never `INTERNAL`/500.
 */
export interface CursorError {
  readonly code: "INVALID_CURSOR"
  readonly message: string
}

// ─── Keyset cursor (internal) ────────────────────────────────────────────────
// Ordering is fixed to the R1 index `(createdAt DESC, id DESC)`. Alternate sort keys
// (updatedAt/name) are deferred until a feature measurably needs them — and each brings
// its own index (R1 § Design: index only measured patterns). The cursor is an opaque
// string to every caller; only this file knows it encodes `(createdAt, id)`.

interface Keyset {
  readonly createdAt: Date
  readonly id: string
}

const encodeCursor = (row: Keyset): string =>
  Buffer.from(JSON.stringify({ c: row.createdAt.toISOString(), i: row.id })).toString("base64url")

/**
 * Decode an opaque cursor. Returns a `CursorError` (never throws) on any malformed value —
 * a bad `JSON.parse`, a wrong shape, or an invalid date — so `findMany` can surface it as
 * client input distinct from an infrastructure `DbError`.
 */
const decodeCursor = (cursor: string): Result<Keyset, CursorError> => {
  const invalid = err<CursorError>({ code: "INVALID_CURSOR", message: "malformed cursor" })
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"))
  } catch {
    return invalid
  }
  if (typeof parsed !== "object" || parsed === null) return invalid
  const { c, i } = parsed as Record<string, unknown>
  if (typeof c !== "string" || typeof i !== "string") return invalid
  const createdAt = new Date(c)
  if (Number.isNaN(createdAt.getTime())) return invalid
  return ok({ createdAt, id: i })
}

/** `archivedAt` predicate for each filter (`deletedAt: null` is applied separately). */
const archivedPredicate = (filter: ProjectFilter) => {
  switch (filter) {
    case "active":
      return { archivedAt: null }
    case "archived":
      return { archivedAt: { not: null } }
    case "all":
      return {}
  }
}

// ─── Curried data-access functions ───────────────────────────────────────────

export const create =
  (db: Db) =>
  async (input: { userId: string; name: string }): Promise<Result<Project, DbError>> => {
    try {
      // status defaults to DRAFT in the schema; lifecycle timestamps default null.
      const project = await db.project.create({
        data: { userId: input.userId, name: input.name },
      })
      return ok(project)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findById =
  (db: Db) =>
  async (input: { id: string; userId: string }): Promise<Result<Project | null, DbError>> => {
    try {
      // Owner-scoped; a soft-deleted row is invisible (deletedAt: null).
      const project = await db.project.findFirst({
        where: { id: input.id, userId: input.userId, deletedAt: null },
      })
      return ok(project)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findMany =
  (db: Db) =>
  async (input: FindManyInput): Promise<Result<FindManyResult, DbError | CursorError>> => {
    let keyset: Keyset | null = null
    if (input.cursor) {
      const decoded = decodeCursor(input.cursor)
      if (!decoded.ok) return decoded // malformed cursor → INVALID_CURSOR (client input)
      keyset = decoded.value
    }
    try {
      // Rows strictly after the cursor under (createdAt DESC, id DESC).
      const after = keyset
        ? {
            OR: [
              { createdAt: { lt: keyset.createdAt } },
              { createdAt: keyset.createdAt, id: { lt: keyset.id } },
            ],
          }
        : {}

      const rows = await db.project.findMany({
        where: {
          userId: input.userId,
          deletedAt: null,
          ...archivedPredicate(input.filter),
          ...after,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: input.limit + 1, // probe one extra row to decide nextCursor
      })

      const hasMore = rows.length > input.limit
      const items = hasMore ? rows.slice(0, input.limit) : rows
      const last = items.at(-1)
      const nextCursor = hasMore && last ? encodeCursor(last) : null
      return ok({ items, nextCursor })
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/**
 * Owner-scoped writes. All return **rows affected** (`updateMany().count`) so the service
 * can map `0 → NOT_FOUND` (missing == foreign, non-enumerating). The write is atomic on
 * `{ id, userId }`, so a concurrent ownership change cannot corrupt state — it just
 * reports `0`.
 */
const affected = async (op: Promise<{ count: number }>): Promise<Result<number, DbError>> => {
  try {
    const { count } = await op
    return ok(count)
  } catch (error) {
    return err(fromPrismaError(error))
  }
}

export const rename =
  (db: Db) =>
  (input: { id: string; userId: string; name: string }): Promise<Result<number, DbError>> =>
    affected(
      db.project.updateMany({
        where: { id: input.id, userId: input.userId },
        data: { name: input.name },
      }),
    )

export const archive =
  (db: Db) =>
  (input: { id: string; userId: string; archivedAt: Date }): Promise<Result<number, DbError>> =>
    affected(
      db.project.updateMany({
        where: { id: input.id, userId: input.userId },
        data: { archivedAt: input.archivedAt },
      }),
    )

export const restore =
  (db: Db) =>
  (input: { id: string; userId: string }): Promise<Result<number, DbError>> =>
    affected(
      db.project.updateMany({
        where: { id: input.id, userId: input.userId },
        data: { archivedAt: null },
      }),
    )

export const remove =
  (db: Db) =>
  (input: { id: string; userId: string; deletedAt: Date }): Promise<Result<number, DbError>> =>
    affected(
      db.project.updateMany({
        where: { id: input.id, userId: input.userId },
        data: { deletedAt: input.deletedAt },
      }),
    )

export const updateStatus =
  (db: Db) =>
  (input: {
    id: string
    userId: string
    status: ProjectStatus
  }): Promise<Result<number, DbError>> =>
    affected(
      db.project.updateMany({
        where: { id: input.id, userId: input.userId },
        data: { status: input.status },
      }),
    )

/** Count a user's live (non-deleted) projects — backs the Free-tier project quota (FT-100). */
export const count =
  (db: Db) =>
  async (input: { userId: string }): Promise<Result<number, DbError>> => {
    try {
      return ok(await db.project.count({ where: { userId: input.userId, deletedAt: null } }))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

/**
 * The `Db`-bound repository the service depends on (each method already has a `Db`
 * applied). `delete` is exposed under the reserved-word-safe name `remove` internally
 * but as `delete` on the port for a natural call site (`repo.delete(...)`).
 */
export interface ProjectRepository {
  create(input: { userId: string; name: string }): Promise<Result<Project, DbError>>
  count(input: { userId: string }): Promise<Result<number, DbError>>
  findById(input: { id: string; userId: string }): Promise<Result<Project | null, DbError>>
  findMany(input: FindManyInput): Promise<Result<FindManyResult, DbError | CursorError>>
  rename(input: { id: string; userId: string; name: string }): Promise<Result<number, DbError>>
  archive(input: { id: string; userId: string; archivedAt: Date }): Promise<Result<number, DbError>>
  restore(input: { id: string; userId: string }): Promise<Result<number, DbError>>
  delete(input: { id: string; userId: string; deletedAt: Date }): Promise<Result<number, DbError>>
  updateStatus(input: {
    id: string
    userId: string
    status: ProjectStatus
  }): Promise<Result<number, DbError>>
}

/** Bind the curried functions to a concrete `Db`, producing the service's port. */
export const bindProjectRepository = (db: Db): ProjectRepository => ({
  create: create(db),
  count: count(db),
  findById: findById(db),
  findMany: findMany(db),
  rename: rename(db),
  archive: archive(db),
  restore: restore(db),
  delete: remove(db),
  updateStatus: updateStatus(db),
})
