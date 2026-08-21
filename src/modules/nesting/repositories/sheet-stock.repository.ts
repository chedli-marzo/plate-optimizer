import {
  type Db,
  type DbError,
  err,
  fromPrismaError,
  ok,
  type Result,
  type SheetStock,
} from "@/server/db"

/**
 * Stock-format data access (FT-160) — the user-owned library (0..n rows per user). Same discipline as
 * the other repositories: one query per function, `fromPrismaError` mapping, never throws, never starts
 * its own transaction, curried on `Db`. Every column is a scalar, so `toView` is a near-identity map.
 *
 * Ownership is enforced **in the query**: mutating/reading a single row scopes by `{ id, userId }`, so a
 * foreign or missing id simply matches zero rows (== `NOT_FOUND`, non-enumerating). The service resolves
 * `userId` from the session, never from client input.
 */

export interface SheetStockView {
  readonly id: string
  readonly userId: string
  readonly label: string
  readonly width: number
  readonly height: number
  readonly thickness: number
  readonly material: string
  readonly pricePerSheet: number | null
  readonly isActive: boolean
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** The mutable field payload (no id/userId/timestamps) — what create/update write. */
export interface SheetStockData {
  readonly label: string
  readonly width: number
  readonly height: number
  readonly thickness: number
  readonly material: string
  readonly pricePerSheet: number | null
  readonly isActive: boolean
}

const toView = (row: SheetStock): SheetStockView => ({
  id: row.id,
  userId: row.userId,
  label: row.label,
  width: row.width,
  height: row.height,
  thickness: row.thickness,
  material: row.material,
  pricePerSheet: row.pricePerSheet,
  isActive: row.isActive,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})

export const create =
  (db: Db) =>
  async (input: {
    userId: string
    data: SheetStockData
  }): Promise<Result<SheetStockView, DbError>> => {
    try {
      const row = await db.sheetStock.create({ data: { userId: input.userId, ...input.data } })
      return ok(toView(row))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const listByUser =
  (db: Db) =>
  async (input: { userId: string }): Promise<Result<SheetStockView[], DbError>> => {
    try {
      const rows = await db.sheetStock.findMany({
        where: { userId: input.userId },
        orderBy: { createdAt: "desc" },
      })
      return ok(rows.map(toView))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/** Active rows only — the engine's candidate formats (FT-160 · R3). */
export const listActiveByUser =
  (db: Db) =>
  async (input: { userId: string }): Promise<Result<SheetStockView[], DbError>> => {
    try {
      const rows = await db.sheetStock.findMany({
        where: { userId: input.userId, isActive: true },
        orderBy: { createdAt: "asc" }, // stable id-independent order feeds the deterministic tie-break
      })
      return ok(rows.map(toView))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findByIdForUser =
  (db: Db) =>
  async (input: {
    id: string
    userId: string
  }): Promise<Result<SheetStockView | null, DbError>> => {
    try {
      const row = await db.sheetStock.findFirst({ where: { id: input.id, userId: input.userId } })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/** Ownership-scoped update — a foreign/missing id matches 0 rows and returns `null` (→ NOT_FOUND). */
export const update =
  (db: Db) =>
  async (input: {
    id: string
    userId: string
    data: SheetStockData
  }): Promise<Result<SheetStockView | null, DbError>> => {
    try {
      const { count } = await db.sheetStock.updateMany({
        where: { id: input.id, userId: input.userId },
        data: input.data,
      })
      if (count === 0) return ok(null)
      const row = await db.sheetStock.findUnique({ where: { id: input.id } })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

/** Ownership-scoped hard delete — returns `false` when nothing matched (foreign/missing id). */
export const remove =
  (db: Db) =>
  async (input: { id: string; userId: string }): Promise<Result<boolean, DbError>> => {
    try {
      const { count } = await db.sheetStock.deleteMany({
        where: { id: input.id, userId: input.userId },
      })
      return ok(count > 0)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

export interface SheetStockRepository {
  create(input: { userId: string; data: SheetStockData }): Promise<Result<SheetStockView, DbError>>
  listByUser(input: { userId: string }): Promise<Result<SheetStockView[], DbError>>
  listActiveByUser(input: { userId: string }): Promise<Result<SheetStockView[], DbError>>
  findByIdForUser(input: {
    id: string
    userId: string
  }): Promise<Result<SheetStockView | null, DbError>>
  update(input: {
    id: string
    userId: string
    data: SheetStockData
  }): Promise<Result<SheetStockView | null, DbError>>
  remove(input: { id: string; userId: string }): Promise<Result<boolean, DbError>>
}

export const bindSheetStockRepository = (db: Db): SheetStockRepository => ({
  create: create(db),
  listByUser: listByUser(db),
  listActiveByUser: listActiveByUser(db),
  findByIdForUser: findByIdForUser(db),
  update: update(db),
  remove: remove(db),
})
