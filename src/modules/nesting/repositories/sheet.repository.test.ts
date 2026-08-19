import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Db, Sheet } from "@/server/db"

import type { Placement } from "../domain/nesting-plan"
import { bindSheetRepository } from "./sheet.repository"

/**
 * Unit tests for the sheet repository (FT-060 · R3 · C1) against a **mock `Db`** — assert the bulk
 * insert payload, the `(nestingJobId, index ASC)` list, the `placements` Json↔Placement[] round-trip,
 * and `DbError` mapping (never throws). Real-Postgres integration deferred (no harness).
 */

const JOB_ID = "job12345678901234567890abcd"
const SHEET_ID = "sht12345678901234567890abcd"

const placements: Placement[] = [
  { partId: "part1234567890abcdefghijkl", x: 10, y: 10, rotation: 0 },
  { partId: "part1234567890abcdefghijkl", x: 120, y: 10, rotation: 90 },
]

const fakeRow: Sheet = {
  id: SHEET_ID,
  nestingJobId: JOB_ID,
  index: 0,
  placements: placements as unknown as Sheet["placements"],
  utilization: 0.25,
}

const delegate = {
  createMany: vi.fn(),
  findMany: vi.fn(),
}
const db = { sheet: delegate } as unknown as Db
const repo = bindSheetRepository(db)

beforeEach(() => {
  vi.clearAllMocks()
})

describe("createMany", () => {
  it("bulk-inserts one row per sheet (placements value→Json) and returns the count", async () => {
    delegate.createMany.mockResolvedValue({ count: 1 })

    const res = await repo.createMany({
      nestingJobId: JOB_ID,
      sheets: [{ index: 0, placements, utilization: 0.25 }],
    })

    expect(delegate.createMany).toHaveBeenCalledWith({
      data: [{ nestingJobId: JOB_ID, index: 0, placements, utilization: 0.25 }],
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(1)
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.createMany.mockRejectedValue(new Error("boom"))
    const res = await repo.createMany({
      nestingJobId: JOB_ID,
      sheets: [{ index: 0, placements, utilization: 0.25 }],
    })
    expect(res.ok).toBe(false)
  })
})

describe("listByJob", () => {
  it("lists a job's sheets index-ASC and round-trips placements Json→Placement[]", async () => {
    delegate.findMany.mockResolvedValue([fakeRow])

    const res = await repo.listByJob({ nestingJobId: JOB_ID })

    expect(delegate.findMany).toHaveBeenCalledWith({
      where: { nestingJobId: JOB_ID },
      orderBy: { index: "asc" },
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value).toHaveLength(1)
      expect(res.value[0]?.placements).toEqual(placements)
    }
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.findMany.mockRejectedValue(new Error("boom"))
    const res = await repo.listByJob({ nestingJobId: JOB_ID })
    expect(res.ok).toBe(false)
  })
})
