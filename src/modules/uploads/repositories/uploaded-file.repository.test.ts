import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Db, UploadedFile } from "@/server/db"

import { bindUploadedFileRepository } from "./uploaded-file.repository"

/**
 * Unit tests for the uploaded-file repository (FT-030 · R4 · C1) against a **mock `Db`** — assert
 * each method issues the project-scoped query with the right args and maps a thrown Prisma error
 * to `DbError` (never throws). Real-Postgres integration (cascade, keyset) is deferred to R7.
 */

const PROJECT_ID = "clh1234567890abcdefghijkl"
const FILE_ID = "abc123file000000000000000"

const fakeFile: UploadedFile = {
  id: FILE_ID,
  projectId: PROJECT_ID,
  storageKey: `projects/${PROJECT_ID}/uploads/${FILE_ID}.dxf`,
  originalName: "part.dxf",
  mimeType: "application/dxf",
  sizeBytes: 1024,
  status: "UPLOADED",
  parseError: null,
  createdAt: new Date("2026-07-04T00:00:00.000Z"),
  updatedAt: new Date("2026-07-04T00:00:00.000Z"),
}

const delegate = {
  create: vi.fn(),
  findMany: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  deleteMany: vi.fn(),
  updateMany: vi.fn(),
}

const db = { uploadedFile: delegate } as unknown as Db
const repo = bindUploadedFileRepository(db)

beforeEach(() => {
  vi.clearAllMocks()
})

describe("create", () => {
  it("inserts with the supplied explicit id and returns the row", async () => {
    delegate.create.mockResolvedValue(fakeFile)

    const res = await repo.create({
      id: FILE_ID,
      projectId: PROJECT_ID,
      storageKey: fakeFile.storageKey,
      originalName: "part.dxf",
      mimeType: "application/dxf",
      sizeBytes: 1024,
    })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(fakeFile)
    expect(delegate.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ id: FILE_ID, projectId: PROJECT_ID }),
    })
  })

  it("maps a thrown Prisma error to a DbError (never throws)", async () => {
    delegate.create.mockRejectedValue(new Error("boom"))

    const res = await repo.create({
      id: FILE_ID,
      projectId: PROJECT_ID,
      storageKey: "k",
      originalName: "p.dxf",
      mimeType: "application/dxf",
      sizeBytes: 1,
    })

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("UNKNOWN")
  })
})

describe("findByProject", () => {
  it("queries project-scoped, newest first", async () => {
    delegate.findMany.mockResolvedValue([fakeFile])

    const res = await repo.findByProject({ projectId: PROJECT_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual([fakeFile])
    expect(delegate.findMany).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID },
      orderBy: { createdAt: "desc" },
    })
  })
})

describe("findById", () => {
  it("scopes by id AND projectId (a foreign file is invisible)", async () => {
    delegate.findFirst.mockResolvedValue(null)

    const res = await repo.findById({ id: FILE_ID, projectId: PROJECT_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBeNull()
    expect(delegate.findFirst).toHaveBeenCalledWith({
      where: { id: FILE_ID, projectId: PROJECT_ID },
    })
  })
})

describe("findByIdUnscoped", () => {
  it("reads by id alone (no projectId scope) and returns the projection", async () => {
    delegate.findUnique.mockResolvedValue({
      id: FILE_ID,
      projectId: PROJECT_ID,
      storageKey: fakeFile.storageKey,
      status: "UPLOADED",
    })

    const res = await repo.findByIdUnscoped({ id: FILE_ID })

    expect(delegate.findUnique).toHaveBeenCalledWith({
      where: { id: FILE_ID },
      select: { id: true, projectId: true, storageKey: true, status: true },
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value?.projectId).toBe(PROJECT_ID)
  })

  it("returns null when the file does not exist", async () => {
    delegate.findUnique.mockResolvedValue(null)

    const res = await repo.findByIdUnscoped({ id: FILE_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBeNull()
  })
})

describe("acquireParseLock", () => {
  it("compare-and-sets a lockable status to PARSING, returning 1 when acquired", async () => {
    delegate.updateMany.mockResolvedValue({ count: 1 })

    const res = await repo.acquireParseLock({ id: FILE_ID, projectId: PROJECT_ID })

    expect(delegate.updateMany).toHaveBeenCalledWith({
      where: {
        id: FILE_ID,
        projectId: PROJECT_ID,
        status: { in: ["UPLOADED", "PARSED", "FAILED"] },
      },
      data: { status: "PARSING", parseError: null },
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(1)
  })

  it("returns 0 when the row is not lockable (already PARSING → service maps ALREADY_PARSING)", async () => {
    delegate.updateMany.mockResolvedValue({ count: 0 })

    const res = await repo.acquireParseLock({ id: FILE_ID, projectId: PROJECT_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(0)
  })
})

describe("delete", () => {
  it("deletes project-scoped and returns rows affected", async () => {
    delegate.deleteMany.mockResolvedValue({ count: 1 })

    const res = await repo.delete({ id: FILE_ID, projectId: PROJECT_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(1)
    expect(delegate.deleteMany).toHaveBeenCalledWith({
      where: { id: FILE_ID, projectId: PROJECT_ID },
    })
  })

  it("returns 0 when nothing matched (foreign/missing)", async () => {
    delegate.deleteMany.mockResolvedValue({ count: 0 })

    const res = await repo.delete({ id: FILE_ID, projectId: PROJECT_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(0)
  })
})

describe("setStatus", () => {
  it("updates status + parseError project-scoped", async () => {
    delegate.updateMany.mockResolvedValue({ count: 1 })

    const res = await repo.setStatus({
      id: FILE_ID,
      projectId: PROJECT_ID,
      status: "FAILED",
      parseError: "bad geometry",
    })

    expect(res.ok).toBe(true)
    expect(delegate.updateMany).toHaveBeenCalledWith({
      where: { id: FILE_ID, projectId: PROJECT_ID },
      data: { status: "FAILED", parseError: "bad geometry" },
    })
  })

  it("defaults parseError to null when omitted", async () => {
    delegate.updateMany.mockResolvedValue({ count: 1 })

    await repo.setStatus({ id: FILE_ID, projectId: PROJECT_ID, status: "PARSING" })

    expect(delegate.updateMany).toHaveBeenCalledWith({
      where: { id: FILE_ID, projectId: PROJECT_ID },
      data: { status: "PARSING", parseError: null },
    })
  })
})
