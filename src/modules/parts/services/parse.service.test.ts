import { beforeEach, describe, expect, it, vi } from "vitest"

import { type Db, dbError } from "@/server/db"
import { parseError } from "@/server/dxf"
import { err, ok } from "@/server/result"
import { storageError } from "@/server/storage"

import type { ParsedDrawing } from "../domain/parsed-drawing"
import type { ConfirmedPartView } from "../repositories/confirmed-part.repository"
import type { DetectedPartView } from "../repositories/detected-part.repository"
import { createParseService } from "./parse.service"

/**
 * Unit tests for `ParseService` (FT-040 · R4 · C4) with **fakes** — no DB, no storage, no
 * `@/server/di`. Asserts orchestration: ownership → lock → read → parse → detect → atomic persist,
 * plus confirm/edit/delete/list. `cause` never surfaces.
 */

const USER = "user_1"
const FILE_ID = "file_1"
const PROJECT_ID = "proj_1"
const DP_ID = "dp_1"

const polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
]
const boundingBox = { minX: 0, minY: 0, maxX: 10, maxY: 10 }

const detectedView: DetectedPartView = {
  id: DP_ID,
  uploadedFileId: FILE_ID,
  polygon,
  boundingBox,
  sourceEntityType: "LWPOLYLINE",
  sourceEntityHandle: "2A",
  sourceEntityHandles: ["2A"],
  createdAt: new Date(0),
}
const confirmedView: ConfirmedPartView = {
  id: "cp_1",
  projectId: PROJECT_ID,
  originDetectedHandle: "2A",
  polygon,
  boundingBox,
  quantity: 1,
  thickness: 1,
  material: "steel",
  rotation: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
}
const drawing: ParsedDrawing = {
  parts: [
    {
      polygon,
      boundingBox,
      sourceEntityType: "LWPOLYLINE",
      sourceEntityHandle: "2A",
      sourceEntityHandles: ["2A"],
    },
  ],
  warnings: [{ code: "UNSUPPORTED_ENTITY", entityType: "LINE", handle: "9F" }],
  normalizedUnit: "mm",
}
const rawGeometry = { normalizedUnit: "mm" as const, entities: [], unsupported: [] }
const VALID_FIELDS = { quantity: 2, thickness: 3, material: "steel", rotation: 0 }

function makeDeps() {
  const txDetected = {
    deleteByFile: vi.fn().mockResolvedValue(ok(0)),
    createMany: vi.fn().mockResolvedValue(ok(1)),
    listByFile: vi.fn(),
    findByIdInProject: vi.fn(),
  }
  const deps = {
    files: {
      findByIdUnscoped: vi
        .fn()
        .mockResolvedValue(
          ok({ id: FILE_ID, projectId: PROJECT_ID, storageKey: "k", status: "UPLOADED" }),
        ),
      acquireParseLock: vi.fn().mockResolvedValue(ok(1)),
      setStatus: vi.fn().mockResolvedValue(ok(1)),
    },
    storage: { get: vi.fn().mockResolvedValue(ok(new Uint8Array([1, 2, 3]))) },
    detected: {
      listByFile: vi.fn().mockResolvedValue(ok([detectedView])),
      findByIdInProject: vi.fn().mockResolvedValue(ok(detectedView)),
      deleteByFile: vi.fn(),
      createMany: vi.fn(),
    },
    confirmed: {
      create: vi.fn().mockResolvedValue(ok(confirmedView)),
      listByProject: vi.fn().mockResolvedValue(ok([confirmedView])),
      countByProject: vi.fn().mockResolvedValue(ok(0)),
      findByIdInProject: vi.fn(),
      update: vi.fn().mockResolvedValue(ok(1)),
      delete: vi.fn().mockResolvedValue(ok(1)),
    },
    projects: {
      get: vi.fn().mockResolvedValue(ok({ status: "FILES_UPLOADED" })),
      advanceStatus: vi.fn().mockResolvedValue(ok(undefined)),
    },
    dxfParser: { parse: vi.fn().mockReturnValue(ok(rawGeometry)) },
    detect: vi.fn().mockReturnValue(drawing),
    fileStatusWriter: vi.fn().mockResolvedValue(ok(1)),
    txDetected,
    bindDetected: vi.fn().mockReturnValue(txDetected),
    bindFileStatus: vi.fn(),
    withTransaction: vi.fn(async (fn: (tx: Db) => Promise<unknown>) => fn({} as Db)),
  }
  deps.bindFileStatus.mockReturnValue(deps.fileStatusWriter)
  const service = createParseService(deps as unknown as Parameters<typeof createParseService>[0])
  return { service, ...deps }
}

let d: ReturnType<typeof makeDeps>
beforeEach(() => {
  d = makeDeps()
})

describe("parse — happy path", () => {
  it("locks, reads, parses, detects, persists atomically, returns views + warnings", async () => {
    const res = await d.service.parse(USER, FILE_ID)

    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.detected).toEqual([detectedView])
    expect(res.value.warnings).toEqual(drawing.warnings)

    // Atomic persist: within the txn, delete → createMany → setStatus PARSED.
    expect(d.withTransaction).toHaveBeenCalledTimes(1)
    expect(d.txDetected.deleteByFile).toHaveBeenCalledWith({ uploadedFileId: FILE_ID })
    expect(d.txDetected.createMany).toHaveBeenCalledWith({
      uploadedFileId: FILE_ID,
      parts: drawing.parts,
    })
    expect(d.fileStatusWriter).toHaveBeenCalledWith({
      id: FILE_ID,
      projectId: PROJECT_ID,
      status: "PARSED",
      parseError: null,
    })
    // Views re-read after commit (ids the UI confirms by).
    expect(d.detected.listByFile).toHaveBeenCalledWith({ uploadedFileId: FILE_ID })
  })

  it("treats zero detected parts as a success", async () => {
    d.detect.mockReturnValue({ parts: [], warnings: [], normalizedUnit: "mm" })
    d.detected.listByFile.mockResolvedValue(ok([]))

    const res = await d.service.parse(USER, FILE_ID)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.detected).toEqual([])
  })

  it("regenerating on re-parse never touches confirmed parts (snapshot invariant, R7)", async () => {
    // A re-parse: the file is already PARSED and a different detected set comes back.
    d.files.findByIdUnscoped.mockResolvedValue(
      ok({ id: FILE_ID, projectId: PROJECT_ID, storageKey: "k", status: "PARSED" }),
    )

    const res = await d.service.parse(USER, FILE_ID)

    expect(res.ok).toBe(true)
    // The persist tx replaces only THIS file's detected set + flips status — ConfirmedPart rows are
    // never read or mutated by parse. Confirmed snapshots survive a re-parse by construction.
    expect(d.txDetected.deleteByFile).toHaveBeenCalledWith({ uploadedFileId: FILE_ID })
    expect(d.confirmed.create).not.toHaveBeenCalled()
    expect(d.confirmed.update).not.toHaveBeenCalled()
    expect(d.confirmed.delete).not.toHaveBeenCalled()
  })
})

describe("parse — ownership", () => {
  it("returns NOT_FOUND when the file does not exist", async () => {
    d.files.findByIdUnscoped.mockResolvedValue(ok(null))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
    expect(d.files.acquireParseLock).not.toHaveBeenCalled()
  })

  it("returns NOT_FOUND when the project is foreign/missing", async () => {
    d.projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })
})

describe("parse — contention", () => {
  it("rejects ALREADY_PARSING on the fast path (status PARSING), without a lock attempt", async () => {
    d.files.findByIdUnscoped.mockResolvedValue(
      ok({ id: FILE_ID, projectId: PROJECT_ID, storageKey: "k", status: "PARSING" }),
    )
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("ALREADY_PARSING")
    expect(d.files.acquireParseLock).not.toHaveBeenCalled()
  })

  it("rejects ALREADY_PARSING when the lock is lost (0 rows)", async () => {
    d.files.acquireParseLock.mockResolvedValue(ok(0))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("ALREADY_PARSING")
    expect(d.storage.get).not.toHaveBeenCalled()
  })
})

describe("parse — failures", () => {
  it("maps a missing object to PARSE_FAILED and writes FAILED + UNREADABLE", async () => {
    d.storage.get.mockResolvedValue(err(storageError("NOT_FOUND")))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("PARSE_FAILED")
    expect(d.files.setStatus).toHaveBeenCalledWith({
      id: FILE_ID,
      projectId: PROJECT_ID,
      status: "FAILED",
      parseError: "UNREADABLE",
    })
  })

  it("maps an infra storage error to INTERNAL and leaves the lock (no FAILED write)", async () => {
    d.storage.get.mockResolvedValue(err(storageError("READ_FAILED")))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
    expect(d.files.setStatus).not.toHaveBeenCalled()
  })

  it("maps parser UNREADABLE/PARSER_ERROR to PARSE_FAILED + FAILED", async () => {
    d.dxfParser.parse.mockReturnValue(err(parseError("UNREADABLE")))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("PARSE_FAILED")
    expect(d.files.setStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: "FAILED", parseError: "UNREADABLE" }),
    )
  })

  it("maps parser TOO_COMPLEX to TOO_COMPLEX + FAILED", async () => {
    d.dxfParser.parse.mockReturnValue(err(parseError("TOO_COMPLEX")))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("TOO_COMPLEX")
    expect(d.files.setStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: "FAILED", parseError: "TOO_COMPLEX" }),
    )
  })

  it("rolls back to INTERNAL when the persist transaction fails", async () => {
    d.txDetected.createMany.mockResolvedValue(err(dbError("UNKNOWN")))
    const res = await d.service.parse(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
    // status was never flipped to PARSED (createMany threw before the status write)
    expect(d.fileStatusWriter).not.toHaveBeenCalled()
  })
})

describe("confirmPart", () => {
  it("copies geometry server-side from the stored detected part + advances on first confirm", async () => {
    const res = await d.service.confirmPart(USER, PROJECT_ID, DP_ID, VALID_FIELDS)

    expect(res.ok).toBe(true)
    expect(d.confirmed.create).toHaveBeenCalledWith({
      projectId: PROJECT_ID,
      originDetectedHandle: "2A",
      polygon, // from the stored DetectedPart, not the client
      boundingBox,
      quantity: 2,
      thickness: 3,
      material: "steel",
      rotation: 0,
    })
    expect(d.projects.advanceStatus).toHaveBeenCalledWith(USER, PROJECT_ID, "PARTS_READY")
  })

  it("never trusts client-supplied geometry (extra fields stripped)", async () => {
    await d.service.confirmPart(USER, PROJECT_ID, DP_ID, {
      ...VALID_FIELDS,
      polygon: [{ x: 999, y: 999 }],
    })
    expect(d.confirmed.create).toHaveBeenCalledWith(expect.objectContaining({ polygon }))
  })

  it("rejects INVALID_FIELDS without creating", async () => {
    const res = await d.service.confirmPart(USER, PROJECT_ID, DP_ID, {
      ...VALID_FIELDS,
      quantity: 0,
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INVALID_FIELDS")
    expect(d.confirmed.create).not.toHaveBeenCalled()
  })

  it("returns NOT_FOUND for a foreign/missing detected part", async () => {
    d.detected.findByIdInProject.mockResolvedValue(ok(null))
    const res = await d.service.confirmPart(USER, PROJECT_ID, DP_ID, VALID_FIELDS)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("does not advance on a later confirm (count > 0)", async () => {
    d.confirmed.countByProject.mockResolvedValue(ok(2))
    await d.service.confirmPart(USER, PROJECT_ID, DP_ID, VALID_FIELDS)
    expect(d.projects.advanceStatus).not.toHaveBeenCalled()
  })

  it("does not advance when the project is not FILES_UPLOADED", async () => {
    d.projects.get.mockResolvedValue(ok({ status: "PARTS_READY" }))
    await d.service.confirmPart(USER, PROJECT_ID, DP_ID, VALID_FIELDS)
    expect(d.projects.advanceStatus).not.toHaveBeenCalled()
  })

  it("is non-fatal when advance fails (the part is already saved)", async () => {
    d.projects.advanceStatus.mockResolvedValue(err({ code: "INVALID_TRANSITION" }))
    const res = await d.service.confirmPart(USER, PROJECT_ID, DP_ID, VALID_FIELDS)
    expect(res.ok).toBe(true)
  })
})

describe("updateConfirmedPart / deleteConfirmedPart", () => {
  it("update: invalid fields → INVALID_FIELDS", async () => {
    const res = await d.service.updateConfirmedPart(USER, PROJECT_ID, "cp_1", {
      ...VALID_FIELDS,
      thickness: -1,
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INVALID_FIELDS")
  })

  it("update: 0 rows → NOT_FOUND", async () => {
    d.confirmed.update.mockResolvedValue(ok(0))
    const res = await d.service.updateConfirmedPart(USER, PROJECT_ID, "cp_1", VALID_FIELDS)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("delete: 0 rows → NOT_FOUND, 1 row → ok", async () => {
    d.confirmed.delete.mockResolvedValueOnce(ok(0))
    const miss = await d.service.deleteConfirmedPart(USER, PROJECT_ID, "cp_1")
    expect(miss.ok).toBe(false)

    d.confirmed.delete.mockResolvedValueOnce(ok(1))
    const hit = await d.service.deleteConfirmedPart(USER, PROJECT_ID, "cp_1")
    expect(hit.ok).toBe(true)
  })
})

describe("listDetected / listConfirmed", () => {
  it("listDetected owner-checks the file's project then returns rows", async () => {
    const res = await d.service.listDetected(USER, FILE_ID)
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual([detectedView])
  })

  it("listDetected → NOT_FOUND for a missing file", async () => {
    d.files.findByIdUnscoped.mockResolvedValue(ok(null))
    const res = await d.service.listDetected(USER, FILE_ID)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("listConfirmed → rows on success, NOT_FOUND on foreign project", async () => {
    const okRes = await d.service.listConfirmed(USER, PROJECT_ID)
    expect(okRes.ok).toBe(true)
    if (okRes.ok) expect(okRes.value).toEqual([confirmedView])

    d.projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const miss = await d.service.listConfirmed(USER, PROJECT_ID)
    expect(miss.ok).toBe(false)
  })
})
