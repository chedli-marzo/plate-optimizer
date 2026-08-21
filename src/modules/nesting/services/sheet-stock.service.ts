import "server-only"

import { err, ok, type Result } from "@/server/result"

import type { SheetStockRepository, SheetStockView } from "../repositories/sheet-stock.repository"
import { validateSheetStock } from "../validators/sheet-stock-validators"

// Re-export the read-model through the service — the sanctioned import for the transport layer
// (ADR-012: actions depend on the service, never a repository directly).
export type { SheetStockView } from "../repositories/sheet-stock.repository"

/**
 * Stock-format library service (FT-160) — CRUD over the user-owned {@link SheetStock} rows, plus the
 * `listActive` read the engine (R3) consumes to build its candidate formats. Ownership is always the
 * session user, whose id the action passes in (never client input); the repository scopes every
 * single-row op by `{ id, userId }`, so a foreign/missing id collapses to `NOT_FOUND` (non-enumerating).
 *
 * No transaction, no status change: a stock row is independent of any project or job. A run only ever
 * reads a **snapshot** of the winning row, so editing/deleting a row here never mutates a past job.
 */

export type SheetStockErrorCode = "INVALID_FIELDS" | "NOT_FOUND" | "INTERNAL"

export interface SheetStockError {
  readonly code: SheetStockErrorCode
  /** Original cause for server-side logging only — never sent to a client. */
  readonly cause?: unknown
}

const stockError = (code: SheetStockErrorCode, cause?: unknown): SheetStockError => ({
  code,
  cause,
})

export interface SheetStockService {
  list(userId: string): Promise<Result<SheetStockView[], SheetStockError>>
  /** Active rows only — the engine's candidate formats (FT-160 · R3). */
  listActive(userId: string): Promise<Result<SheetStockView[], SheetStockError>>
  create(userId: string, fields: unknown): Promise<Result<SheetStockView, SheetStockError>>
  update(
    userId: string,
    id: string,
    fields: unknown,
  ): Promise<Result<SheetStockView, SheetStockError>>
  remove(userId: string, id: string): Promise<Result<void, SheetStockError>>
}

export function createSheetStockService({
  repo,
}: {
  repo: SheetStockRepository
}): SheetStockService {
  return {
    async list(userId) {
      const rows = await repo.listByUser({ userId })
      if (!rows.ok) return err(stockError("INTERNAL", rows.error))
      return ok(rows.value)
    },

    async listActive(userId) {
      const rows = await repo.listActiveByUser({ userId })
      if (!rows.ok) return err(stockError("INTERNAL", rows.error))
      return ok(rows.value)
    },

    async create(userId, fields) {
      const validated = validateSheetStock(fields)
      if (!validated.ok) return err(stockError("INVALID_FIELDS"))

      const created = await repo.create({ userId, data: validated.value })
      if (!created.ok) return err(stockError("INTERNAL", created.error))
      return ok(created.value)
    },

    async update(userId, id, fields) {
      const validated = validateSheetStock(fields)
      if (!validated.ok) return err(stockError("INVALID_FIELDS"))

      const updated = await repo.update({ id, userId, data: validated.value })
      if (!updated.ok) return err(stockError("INTERNAL", updated.error))
      if (!updated.value) return err(stockError("NOT_FOUND")) // foreign/missing id matched 0 rows
      return ok(updated.value)
    },

    async remove(userId, id) {
      const removed = await repo.remove({ id, userId })
      if (!removed.ok) return err(stockError("INTERNAL", removed.error))
      if (!removed.value) return err(stockError("NOT_FOUND"))
      return ok(undefined)
    },
  }
}
