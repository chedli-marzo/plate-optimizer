import { beforeEach, describe, expect, it, vi } from "vitest"

import type { UploadedFile } from "@/server/db"
import { err, ok } from "@/server/result"

import { createUploadService, type ProjectAccessPort, type UploadInputFile } from "./upload.service"
import type { UploadedFileRepository } from "../repositories/uploaded-file.repository"
import type { StorageService } from "@/server/storage"

const USER = "user_1"
const PROJECT = "clh1234567890abcdefghijkl"
const LIMITS = { maxBytes: 100, maxFiles: 3 }

const dxf = new TextEncoder().encode("0\nSECTION\n") // valid opener, 10 bytes

const file = (filename: string, bytes = dxf): UploadInputFile => ({
  filename,
  mimeType: "application/octet-stream",
  bytes,
})

const fakeRow = (id: string): UploadedFile => ({
  id,
  projectId: PROJECT,
  storageKey: `projects/${PROJECT}/uploads/${id}.dxf`,
  originalName: "part.dxf",
  mimeType: "application/octet-stream",
  sizeBytes: 10,
  status: "UPLOADED",
  parseError: null,
  createdAt: new Date("2026-07-04T00:00:00.000Z"),
  updatedAt: new Date("2026-07-04T00:00:00.000Z"),
})

let repo: {
  [K in keyof UploadedFileRepository]: ReturnType<typeof vi.fn>
}
let storage: { put: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> }
let projects: { get: ReturnType<typeof vi.fn>; advanceStatus: ReturnType<typeof vi.fn> }
let ids: string[]

const build = () =>
  createUploadService({
    repo: repo as unknown as UploadedFileRepository,
    storage: storage as unknown as StorageService,
    projects: projects as unknown as ProjectAccessPort,
    newId: () => ids.shift() ?? "id_fallback",
    limits: LIMITS,
  })

beforeEach(() => {
  ids = ["id_1", "id_2", "id_3", "id_4"]
  repo = {
    // Default: persist succeeds, echoing the supplied id. Failure-path tests override it.
    create: vi.fn((input: { id: string }) => Promise.resolve(ok(fakeRow(input.id)))),
    findByProject: vi.fn(),
    findById: vi.fn(),
    findByIdUnscoped: vi.fn(),
    acquireParseLock: vi.fn(),
    delete: vi.fn(),
    setStatus: vi.fn(),
  }
  storage = {
    put: vi.fn().mockResolvedValue(ok({})),
    delete: vi.fn().mockResolvedValue(ok(undefined)),
  }
  projects = {
    get: vi.fn().mockResolvedValue(ok({ status: "DRAFT" })),
    advanceStatus: vi.fn().mockResolvedValue(ok(undefined)),
  }
})

describe("upload — whole-request gates", () => {
  it("foreign/missing project → NOT_FOUND and nothing stored", async () => {
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await build().upload(USER, PROJECT, [file("a.dxf")])

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
    expect(storage.put).not.toHaveBeenCalled()
    expect(repo.create).not.toHaveBeenCalled()
  })

  it("empty batch → NO_FILES", async () => {
    const res = await build().upload(USER, PROJECT, [])
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NO_FILES")
    expect(storage.put).not.toHaveBeenCalled()
  })

  it("over maxFiles → TOO_MANY_FILES", async () => {
    const res = await build().upload(USER, PROJECT, [
      file("a.dxf"),
      file("b.dxf"),
      file("c.dxf"),
      file("d.dxf"),
    ])
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("TOO_MANY_FILES")
  })
})

describe("upload — partial success", () => {
  it("mixed batch: valid stored, invalid rejected, order preserved", async () => {
    const res = await build().upload(USER, PROJECT, [
      file("first.dxf"),
      file("bad.txt"), // wrong extension → EXTENSION
      file("third.dxf"),
    ])

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.uploaded.map((u) => u.id)).toEqual(["id_1", "id_2"])
      expect(res.value.rejected).toEqual([{ name: "bad.txt", reason: "EXTENSION" }])
    }
    expect(storage.put).toHaveBeenCalledTimes(2)
    expect(storage.put).toHaveBeenCalledWith(
      `projects/${PROJECT}/uploads/id_1.dxf`,
      dxf,
      "application/dxf",
    )
  })

  it("storage.put failure for one file → rejected STORAGE, others proceed", async () => {
    storage.put
      .mockResolvedValueOnce(err({ code: "WRITE_FAILED", message: "x" }))
      .mockResolvedValueOnce(ok({}))

    const res = await build().upload(USER, PROJECT, [file("a.dxf"), file("b.dxf")])

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.rejected).toEqual([{ name: "a.dxf", reason: "STORAGE" }])
      expect(res.value.uploaded).toHaveLength(1)
    }
  })

  it("DB create failure after put → compensating storage.delete, rejected STORAGE", async () => {
    storage.put.mockResolvedValue(ok({}))
    repo.create.mockResolvedValue(err({ code: "UNKNOWN", message: "db down" }))

    const res = await build().upload(USER, PROJECT, [file("a.dxf")])

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.rejected).toEqual([{ name: "a.dxf", reason: "STORAGE" }])
    expect(storage.delete).toHaveBeenCalledWith(`projects/${PROJECT}/uploads/id_1.dxf`)
  })

  it("a failing compensating delete is swallowed (still rejected, no throw)", async () => {
    storage.put.mockResolvedValue(ok({}))
    repo.create.mockResolvedValue(err({ code: "UNKNOWN", message: "db down" }))
    storage.delete.mockResolvedValue(err({ code: "DELETE_FAILED", message: "x" }))

    const res = await build().upload(USER, PROJECT, [file("a.dxf")])

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.rejected[0]?.reason).toBe("STORAGE")
  })
})

describe("upload — status advance", () => {
  it("DRAFT + ≥1 landed → advanceStatus(FILES_UPLOADED) once", async () => {
    await build().upload(USER, PROJECT, [file("a.dxf")])
    expect(projects.advanceStatus).toHaveBeenCalledExactlyOnceWith(USER, PROJECT, "FILES_UPLOADED")
  })

  it("non-DRAFT project → advanceStatus not called", async () => {
    projects.get.mockResolvedValue(ok({ status: "FILES_UPLOADED" }))
    await build().upload(USER, PROJECT, [file("a.dxf")])
    expect(projects.advanceStatus).not.toHaveBeenCalled()
  })

  it("all files rejected → advanceStatus not called", async () => {
    await build().upload(USER, PROJECT, [file("bad.txt")])
    expect(projects.advanceStatus).not.toHaveBeenCalled()
  })

  it("advanceStatus failure is non-fatal (upload still ok)", async () => {
    projects.advanceStatus.mockResolvedValue(err({ code: "INVALID_TRANSITION" }))
    const res = await build().upload(USER, PROJECT, [file("a.dxf")])
    expect(res.ok).toBe(true)
  })
})

describe("delete", () => {
  it("deletes a file in any status (row + best-effort object)", async () => {
    repo.findById.mockResolvedValue(ok({ ...fakeRow("id_1"), status: "PARSED" }))
    repo.delete.mockResolvedValue(ok(1))

    const res = await build().delete(USER, PROJECT, "id_1")

    expect(res.ok).toBe(true)
    expect(repo.delete).toHaveBeenCalledWith({ id: "id_1", projectId: PROJECT })
    expect(storage.delete).toHaveBeenCalledWith(`projects/${PROJECT}/uploads/id_1.dxf`)
  })

  it("foreign project → NOT_FOUND", async () => {
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await build().delete(USER, PROJECT, "id_1")
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
    expect(repo.delete).not.toHaveBeenCalled()
  })

  it("missing/foreign file (null) → NOT_FOUND", async () => {
    repo.findById.mockResolvedValue(ok(null))
    const res = await build().delete(USER, PROJECT, "id_1")
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("repo.delete affecting 0 rows → NOT_FOUND", async () => {
    repo.findById.mockResolvedValue(ok(fakeRow("id_1")))
    repo.delete.mockResolvedValue(ok(0))
    const res = await build().delete(USER, PROJECT, "id_1")
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("best-effort object delete failure still returns ok", async () => {
    repo.findById.mockResolvedValue(ok(fakeRow("id_1")))
    repo.delete.mockResolvedValue(ok(1))
    storage.delete.mockResolvedValue(err({ code: "DELETE_FAILED", message: "x" }))
    const res = await build().delete(USER, PROJECT, "id_1")
    expect(res.ok).toBe(true)
  })
})

describe("list", () => {
  it("foreign project → NOT_FOUND", async () => {
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await build().list(USER, PROJECT)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("ok → the repo's files", async () => {
    const rows = [fakeRow("id_1")]
    repo.findByProject.mockResolvedValue(ok(rows))
    const res = await build().list(USER, PROJECT)
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBe(rows)
  })

  it("repo failure → INTERNAL (carries the cause)", async () => {
    const cause = new Error("db down")
    repo.findByProject.mockResolvedValue(err({ code: "UNKNOWN", cause }))
    const res = await build().list(USER, PROJECT)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("INTERNAL")
      expect(res.error.cause).toBe(cause)
    }
  })
})
