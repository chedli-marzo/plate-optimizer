import { beforeEach, describe, expect, it, vi } from "vitest"

import { err, ok } from "@/server/result"

import type { SheetStockRepository, SheetStockView } from "../repositories/sheet-stock.repository"
import { createSheetStockService } from "./sheet-stock.service"

/**
 * FT-160 · R1. Unit tests with a hand-built fake repository (no `@/server/di`). Load-bearing: validation
 * gates writes (`INVALID_FIELDS`), ownership collapses a foreign/missing id to `NOT_FOUND` (the repo
 * matches 0 rows and returns null/false), and a repo fault surfaces as `INTERNAL`.
 */

const USER = "user_1"
const view = (over: Partial<SheetStockView> = {}): SheetStockView => ({
  id: "stk_1",
  userId: USER,
  label: "Machine A — 2000×1000",
  width: 2000,
  height: 1000,
  thickness: 3,
  material: "Steel",
  pricePerSheet: 50,
  isActive: true,
  createdAt: new Date("2026-08-21T00:00:00.000Z"),
  updatedAt: new Date("2026-08-21T00:00:00.000Z"),
  ...over,
})

const validFields = {
  label: "Machine A",
  width: "2000",
  height: "1000",
  thickness: "3",
  material: "Steel",
  pricePerSheet: "50",
}

const build = () => {
  const repo = {
    create: vi.fn(),
    listByUser: vi.fn(),
    listActiveByUser: vi.fn(),
    findByIdForUser: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  } satisfies SheetStockRepository
  return { repo, service: createSheetStockService({ repo }) }
}

beforeEach(() => vi.clearAllMocks())

describe("SheetStockService", () => {
  it("list returns the user's rows", async () => {
    const { service, repo } = build()
    repo.listByUser.mockResolvedValue(ok([view()]))
    const res = await service.list(USER)
    expect(res.ok && res.value).toHaveLength(1)
    expect(repo.listByUser).toHaveBeenCalledWith({ userId: USER })
  })

  it("listActive queries only active rows (engine candidates)", async () => {
    const { service, repo } = build()
    repo.listActiveByUser.mockResolvedValue(ok([view()]))
    await service.listActive(USER)
    expect(repo.listActiveByUser).toHaveBeenCalledWith({ userId: USER })
  })

  it("create validates then persists (string inputs coerced)", async () => {
    const { service, repo } = build()
    repo.create.mockResolvedValue(ok(view()))
    const res = await service.create(USER, validFields)
    expect(res.ok).toBe(true)
    expect(repo.create).toHaveBeenCalledWith({
      userId: USER,
      data: expect.objectContaining({ width: 2000, height: 1000, thickness: 3, isActive: true }),
    })
  })

  it("create rejects invalid fields without touching the repo", async () => {
    const { service, repo } = build()
    const res = await service.create(USER, { ...validFields, width: "-1" })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INVALID_FIELDS")
    expect(repo.create).not.toHaveBeenCalled()
  })

  it("update maps a 0-row (foreign/missing id) result to NOT_FOUND", async () => {
    const { service, repo } = build()
    repo.update.mockResolvedValue(ok(null))
    const res = await service.update(USER, "nope", validFields)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("remove maps a false (nothing deleted) result to NOT_FOUND", async () => {
    const { service, repo } = build()
    repo.remove.mockResolvedValue(ok(false))
    const res = await service.remove(USER, "nope")
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("remove succeeds when a row was deleted", async () => {
    const { service, repo } = build()
    repo.remove.mockResolvedValue(ok(true))
    const res = await service.remove(USER, "stk_1")
    expect(res.ok).toBe(true)
    expect(repo.remove).toHaveBeenCalledWith({ id: "stk_1", userId: USER })
  })

  it("surfaces a repo fault as INTERNAL", async () => {
    const { service, repo } = build()
    repo.listByUser.mockResolvedValue(err({ code: "DB", cause: new Error("boom") }))
    const res = await service.list(USER)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })
})
