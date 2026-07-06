import {
  type Db,
  type DbError,
  err,
  type FileStatus,
  fromPrismaError,
  ok,
  type Result,
  type UploadedFile,
} from "@/server/db"

/**
 * Uploaded-file data access (FT-030 · R4). The **only** code that touches the `uploadedFile`
 * Prisma delegate — the layer boundary that keeps SQL out of the service (ADR-012).
 *
 * **Dumb and business-rule agnostic.** Each function runs one query and maps Prisma failures to
 * `DbError` via `fromPrismaError` — it **never throws across its boundary**. `UploadedFile` has no
 * owner column: every method is **project-scoped** (`where: { …, projectId }`), and the caller
 * (`UploadService`) has already resolved the project through `ProjectService` (owner-scoped). The
 * service interprets a `null` read / `0` rows-affected as `NOT_FOUND` (missing == foreign).
 *
 * **Curried on `Db`** (`create(db)(input)`) so the same function runs against the singleton or a
 * transaction client. `bindUploadedFileRepository(db)` produces the `UploadedFileRepository` port.
 */

export const create =
  (db: Db) =>
  async (input: {
    id: string // app-generated cuid (R4) — supplied so the storage key can embed it pre-insert
    projectId: string
    storageKey: string
    originalName: string
    mimeType: string
    sizeBytes: number
  }): Promise<Result<UploadedFile, DbError>> => {
    try {
      // status defaults to UPLOADED in the schema.
      const file = await db.uploadedFile.create({ data: input })
      return ok(file)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findByProject =
  (db: Db) =>
  async (input: { projectId: string }): Promise<Result<UploadedFile[], DbError>> => {
    try {
      const files = await db.uploadedFile.findMany({
        where: { projectId: input.projectId },
        orderBy: { createdAt: "desc" }, // matches the (projectId, createdAt DESC) index (R1)
      })
      return ok(files)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findById =
  (db: Db) =>
  async (input: {
    id: string
    projectId: string
  }): Promise<Result<UploadedFile | null, DbError>> => {
    try {
      // Project-scoped: a file from another project is invisible.
      const file = await db.uploadedFile.findFirst({
        where: { id: input.id, projectId: input.projectId },
      })
      return ok(file)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/**
 * **Unscoped-by-project** read (FT-040 · R4) — `ParseService` starts from a `fileId` alone (it doesn't
 * yet know the project). Safe: the caller owner-checks the returned `projectId` through
 * `ProjectService` immediately, and both a missing row (`null`) and a foreign project collapse to
 * `NOT_FOUND` (no existence leak). Returns only the projection `parse` needs, never the full row.
 */
export const findByIdUnscoped =
  (db: Db) =>
  async (input: {
    id: string
  }): Promise<
    Result<
      { id: string; projectId: string; storageKey: string; status: FileStatus } | null,
      DbError
    >
  > => {
    try {
      const file = await db.uploadedFile.findUnique({
        where: { id: input.id },
        select: { id: true, projectId: true, storageKey: true, status: true },
      })
      return ok(file)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/**
 * Project-scoped writes return **rows affected** (`…Many().count`) so the service maps `0 →
 * NOT_FOUND` (missing == foreign, non-enumerating). Atomic on `{ id, projectId }`.
 */
const affected = async (op: Promise<{ count: number }>): Promise<Result<number, DbError>> => {
  try {
    const { count } = await op
    return ok(count)
  } catch (error) {
    return err(fromPrismaError(error))
  }
}

export const remove =
  (db: Db) =>
  (input: { id: string; projectId: string }): Promise<Result<number, DbError>> =>
    affected(db.uploadedFile.deleteMany({ where: { id: input.id, projectId: input.projectId } }))

export const setStatus =
  (db: Db) =>
  (input: {
    id: string
    projectId: string
    status: FileStatus
    parseError?: string | null
  }): Promise<Result<number, DbError>> =>
    affected(
      db.uploadedFile.updateMany({
        where: { id: input.id, projectId: input.projectId },
        data: { status: input.status, parseError: input.parseError ?? null },
      }),
    )

/**
 * The FT-040 parse **lock** — an atomic compare-and-set, not read-then-write, so it is race-free ("one
 * parse per file"). The allowed-from set (`UPLOADED | PARSED | FAILED`, i.e. everything except
 * `PARSING`) lives in the `where` clause because only SQL atomicity makes it a real lock. Returns rows
 * affected: `1` = acquired (status now `PARSING`); `0` = the row wasn't lockable — it was already
 * `PARSING` (the service maps this to `ALREADY_PARSING`). Re-entrant by design (`PARSED`/`FAILED` are
 * lockable → re-parse); contrast `Project.status`, which is forward-only.
 */
export const acquireParseLock =
  (db: Db) =>
  (input: { id: string; projectId: string }): Promise<Result<number, DbError>> =>
    affected(
      db.uploadedFile.updateMany({
        where: {
          id: input.id,
          projectId: input.projectId,
          status: { in: ["UPLOADED", "PARSED", "FAILED"] },
        },
        data: { status: "PARSING", parseError: null },
      }),
    )

// ─── Port ────────────────────────────────────────────────────────────────────

/**
 * The `Db`-bound repository the service depends on. `delete` is `remove` internally
 * (reserved-word-safe) but `delete` on the port for a natural call site. `setStatus` is reserved
 * for FT-040 (FT-030 never writes a non-`UPLOADED` status).
 */
export interface UploadedFileRepository {
  create(input: {
    id: string
    projectId: string
    storageKey: string
    originalName: string
    mimeType: string
    sizeBytes: number
  }): Promise<Result<UploadedFile, DbError>>
  findByProject(input: { projectId: string }): Promise<Result<UploadedFile[], DbError>>
  findById(input: { id: string; projectId: string }): Promise<Result<UploadedFile | null, DbError>>
  findByIdUnscoped(input: {
    id: string
  }): Promise<
    Result<
      { id: string; projectId: string; storageKey: string; status: FileStatus } | null,
      DbError
    >
  >
  acquireParseLock(input: { id: string; projectId: string }): Promise<Result<number, DbError>>
  delete(input: { id: string; projectId: string }): Promise<Result<number, DbError>>
  setStatus(input: {
    id: string
    projectId: string
    status: FileStatus
    parseError?: string | null
  }): Promise<Result<number, DbError>>
}

/** Bind the curried functions to a concrete `Db`, producing the service's port. */
export const bindUploadedFileRepository = (db: Db): UploadedFileRepository => ({
  create: create(db),
  findByProject: findByProject(db),
  findById: findById(db),
  findByIdUnscoped: findByIdUnscoped(db),
  acquireParseLock: acquireParseLock(db),
  delete: remove(db),
  setStatus: setStatus(db),
})
