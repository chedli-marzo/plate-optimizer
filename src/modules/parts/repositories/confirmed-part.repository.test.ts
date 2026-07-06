import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ConfirmedPart, Db } from "@/server/db"

import { bindConfirmedPartRepository } from "./confirmed-part.repository"

/**
 * Unit tests for the confirmed-part repository (FT-040 · R4 · C2) against a **mock `Db`** — assert the
 * project-scoped query shape (no join — `ConfirmedPart` has `projectId`), the Json↔view mapping, and
 * `DbError` mapping (never throws). Real-Postgres integration is deferred to R7.
 */

const PROJECT_ID = "proj1234567890abcdefghijkl"
const ID = "cp1234567890abcdefghijklmn"

const polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
]
const boundingBox = { minX: 0, minY: 0, maxX: 10, maxY: 10 }

const fakeRow: ConfirmedPart = {
  id: ID,
  projectId: PROJECT_ID,
  originDetectedHandle: "2A",
  polygon,
  boundingBox,
  quantity: 2,
  thickness: 3,
  material: "steel",
  rotation: 0,
  createdAt: new Date("2026-07-05T00:00:00.000Z"),
  updatedAt: new Date("2026-07-05T00:00:00.000Z"),
}

const delegate = {
  create: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  findFirst: vi.fn(),
  updateMany: vi.fn(),
  deleteMany: vi.fn(),
}
const db = { confirmedPart: delegate } as unknown as Db
const repo = bindConfirmedPartRepository(db)

beforeEach(() => {
  vi.clearAllMocks()
})

describe("create", () => {
  it("persists the snapshot + fields and re-types Json to the view", async () => {
    delegate.create.mockResolvedValue(fakeRow)

    const res = await repo.create({
      projectId: PROJECT_ID,
      originDetectedHandle: "2A",
      polygon,
      boundingBox,
      quantity: 2,
      thickness: 3,
      material: "steel",
      rotation: 0,
    })

    expect(delegate.create).toHaveBeenCalledWith({
      data: {
        projectId: PROJECT_ID,
        originDetectedHandle: "2A",
        polygon,
        boundingBox,
        quantity: 2,
        thickness: 3,
        material: "steel",
        rotation: 0,
      },
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.polygon).toEqual(polygon)
      expect(res.value.material).toBe("steel")
    }
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.create.mockRejectedValue(new Error("boom"))
    const res = await repo.create({
      projectId: PROJECT_ID,
      originDetectedHandle: null,
      polygon,
      boundingBox,
      quantity: 1,
      thickness: 1,
      material: "al",
      rotation: 0,
    })
    expect(res.ok).toBe(false)
  })
})

describe("listByProject", () => {
  it("queries project-scoped, ordered by createdAt desc", async () => {
    delegate.findMany.mockResolvedValue([fakeRow])

    const res = await repo.listByProject({ projectId: PROJECT_ID })

    expect(delegate.findMany).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID },
      orderBy: { createdAt: "desc" },
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value[0]!.boundingBox).toEqual(boundingBox)
  })
})

describe("countByProject", () => {
  it("counts project-scoped rows", async () => {
    delegate.count.mockResolvedValue(4)

    const res = await repo.countByProject({ projectId: PROJECT_ID })

    expect(delegate.count).toHaveBeenCalledWith({ where: { projectId: PROJECT_ID } })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(4)
  })
})

describe("findByIdInProject", () => {
  it("is directly project-scoped (no join)", async () => {
    delegate.findFirst.mockResolvedValue(fakeRow)

    const res = await repo.findByIdInProject({ id: ID, projectId: PROJECT_ID })

    expect(delegate.findFirst).toHaveBeenCalledWith({ where: { id: ID, projectId: PROJECT_ID } })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value?.id).toBe(ID)
  })
})

describe("update", () => {
  it("updates project-scoped and returns rows affected", async () => {
    delegate.updateMany.mockResolvedValue({ count: 1 })
    const data = { quantity: 5, thickness: 2, material: "brass", rotation: 90 }

    const res = await repo.update({ id: ID, projectId: PROJECT_ID, data })

    expect(delegate.updateMany).toHaveBeenCalledWith({
      where: { id: ID, projectId: PROJECT_ID },
      data,
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(1)
  })

  it("returns 0 rows when nothing matches (service maps to NOT_FOUND)", async () => {
    delegate.updateMany.mockResolvedValue({ count: 0 })
    const res = await repo.update({
      id: ID,
      projectId: "other",
      data: { quantity: 1, thickness: 1, material: "al", rotation: 0 },
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(0)
  })
})

describe("delete", () => {
  it("deletes project-scoped and returns rows affected", async () => {
    delegate.deleteMany.mockResolvedValue({ count: 1 })

    const res = await repo.delete({ id: ID, projectId: PROJECT_ID })

    expect(delegate.deleteMany).toHaveBeenCalledWith({ where: { id: ID, projectId: PROJECT_ID } })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(1)
  })
})
