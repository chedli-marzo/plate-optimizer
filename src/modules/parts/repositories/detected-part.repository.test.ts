import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Db, DetectedPart } from "@/server/db"

import type { DetectedPartCandidate } from "../domain/parsed-drawing"
import { bindDetectedPartRepository } from "./detected-part.repository"

/**
 * Unit tests for the detected-part repository (FT-040 · R4 · C2) against a **mock `Db`** — assert each
 * method issues the right query (scope, `orderBy`, Json cast) and maps a thrown Prisma error to
 * `DbError` (never throws). Real-Postgres integration (the actual `COLLATE "C"` byte ordering, cascade,
 * the join scope executing) is deferred to R7 — the collation was verified live against Neon in C1.
 */

const FILE_ID = "file1234567890abcdefghijkl"
const PROJECT_ID = "proj1234567890abcdefghijkl"

const polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
]
const boundingBox = { minX: 0, minY: 0, maxX: 10, maxY: 10 }

const fakeRow: DetectedPart = {
  id: "dp1234567890abcdefghijklmn",
  uploadedFileId: FILE_ID,
  polygon,
  boundingBox,
  sourceEntityType: "LWPOLYLINE",
  sourceEntityHandle: "2A",
  sourceEntityHandles: ["2A"],
  createdAt: new Date("2026-07-05T00:00:00.000Z"),
}

const delegate = {
  findMany: vi.fn(),
  findFirst: vi.fn(),
  deleteMany: vi.fn(),
  createMany: vi.fn(),
}
const db = { detectedPart: delegate } as unknown as Db
const repo = bindDetectedPartRepository(db)

beforeEach(() => {
  vi.clearAllMocks()
})

describe("listByFile", () => {
  it("queries file-scoped, ordered by sourceEntityHandle asc, and re-types Json to the view", async () => {
    delegate.findMany.mockResolvedValue([fakeRow])

    const res = await repo.listByFile({ uploadedFileId: FILE_ID })

    expect(delegate.findMany).toHaveBeenCalledWith({
      where: { uploadedFileId: FILE_ID },
      orderBy: { sourceEntityHandle: "asc" },
    })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value).toHaveLength(1)
    expect(res.value[0]!.polygon).toEqual(polygon)
    expect(res.value[0]!.boundingBox).toEqual(boundingBox)
    expect(res.value[0]!.sourceEntityType).toBe("LWPOLYLINE")
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.findMany.mockRejectedValue(new Error("boom"))

    const res = await repo.listByFile({ uploadedFileId: FILE_ID })

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("UNKNOWN")
  })
})

describe("findByIdInProject", () => {
  it("joins through the owning file so a foreign project is invisible", async () => {
    delegate.findFirst.mockResolvedValue(fakeRow)

    const res = await repo.findByIdInProject({ id: fakeRow.id, projectId: PROJECT_ID })

    expect(delegate.findFirst).toHaveBeenCalledWith({
      where: { id: fakeRow.id, uploadedFile: { projectId: PROJECT_ID } },
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value?.id).toBe(fakeRow.id)
  })

  it("returns null when the part is not found (missing == foreign)", async () => {
    delegate.findFirst.mockResolvedValue(null)

    const res = await repo.findByIdInProject({ id: "nope", projectId: PROJECT_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBeNull()
  })
})

describe("deleteByFile", () => {
  it("deletes the file's set and returns rows affected", async () => {
    delegate.deleteMany.mockResolvedValue({ count: 3 })

    const res = await repo.deleteByFile({ uploadedFileId: FILE_ID })

    expect(delegate.deleteMany).toHaveBeenCalledWith({ where: { uploadedFileId: FILE_ID } })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(3)
  })
})

describe("createMany", () => {
  it("maps candidates to rows (attaches fileId, casts geometry) and returns the count", async () => {
    delegate.createMany.mockResolvedValue({ count: 1 })
    const candidate: DetectedPartCandidate = {
      polygon,
      boundingBox,
      sourceEntityType: "CIRCLE",
      sourceEntityHandle: "2B",
      sourceEntityHandles: ["2B"],
    }

    const res = await repo.createMany({ uploadedFileId: FILE_ID, parts: [candidate] })

    expect(delegate.createMany).toHaveBeenCalledWith({
      data: [
        {
          uploadedFileId: FILE_ID,
          polygon,
          boundingBox,
          sourceEntityType: "CIRCLE",
          sourceEntityHandle: "2B",
          sourceEntityHandles: ["2B"],
        },
      ],
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(1)
  })

  it("maps a thrown error to DbError", async () => {
    delegate.createMany.mockRejectedValue(new Error("boom"))

    const res = await repo.createMany({ uploadedFileId: FILE_ID, parts: [] })

    expect(res.ok).toBe(false)
  })
})
