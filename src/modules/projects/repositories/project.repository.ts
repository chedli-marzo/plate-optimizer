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

/** List scope. All three exclude soft-deleted rows; this is a query scope, not auth. */
export type ProjectFilter = "active" | "archived" | "all"

export interface FindManyInput {
  readonly userId: string
  readonly filter: ProjectFilter
  /** Opaque keyset cursor from a previous page (encoding is internal to this file). */
  readonly cursor?: string | null
  /** Page size (validated upstream in R3); the probe fetches `limit + 1`. */
  readonly limit: number
}

export interface FindManyResult {
  readonly items: Project[]
  readonly nextCursor: string | null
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

/** Decode an opaque cursor. Throws on a malformed value — caught by the caller's
 *  try/catch and normalized to a `DbError` (never leaks; service maps to INTERNAL). */
const decodeCursor = (cursor: string): Keyset => {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"))
  if (typeof parsed !== "object" || parsed === null) throw new Error("malformed cursor")
  const { c, i } = parsed as Record<string, unknown>
  if (typeof c !== "string" || typeof i !== "string") throw new Error("malformed cursor")
  const createdAt = new Date(c)
  if (Number.isNaN(createdAt.getTime())) throw new Error("malformed cursor")
  return { createdAt, id: i }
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
  async (input: FindManyInput): Promise<Result<FindManyResult, DbError>> => {
    try {
      const keyset = input.cursor ? decodeCursor(input.cursor) : null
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

// ─── Port ────────────────────────────────────────────────────────────────────

/**
 * The `Db`-bound repository the service depends on (each method already has a `Db`
 * applied). `delete` is exposed under the reserved-word-safe name `remove` internally
 * but as `delete` on the port for a natural call site (`repo.delete(...)`).
 */
export interface ProjectRepository {
  create(input: { userId: string; name: string }): Promise<Result<Project, DbError>>
  findById(input: { id: string; userId: string }): Promise<Result<Project | null, DbError>>
  findMany(input: FindManyInput): Promise<Result<FindManyResult, DbError>>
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
  findById: findById(db),
  findMany: findMany(db),
  rename: rename(db),
  archive: archive(db),
  restore: restore(db),
  delete: remove(db),
  updateStatus: updateStatus(db),
})
