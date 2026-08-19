import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ServerSession } from "@/server/auth/session"
import { getServerSession } from "@/server/auth/session"
import type { UploadedFile } from "@/server/db"
import { uploadService } from "@/server/di"

import { GET, POST } from "./route"

/**
 * Handler-level tests for the upload collection route (FT-030 · R5). The route's job is transport:
 * authenticate → validate well-formedness (real R3 `projectIdParamSchema`) → call the service → map
 * the `Result`. The session + service seam is **mocked** (no DB, no storage), so this is
 * handler-level. Load-bearing assertions: unauth is a JSON 401 (never a redirect); a bad
 * `projectId` 400s before the service; the processed-batch body is 2xx (201/200); the list omits
 * `storageKey`; an `INTERNAL` fault never leaks its `cause`.
 *
 * `env` is mocked so `MAX_BATCH_BYTES` (= `MAX_UPLOAD_BYTES × MAX_UPLOAD_FILES`) is a small, known
 * value the `Content-Length` 413 gate can be exercised against.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({ uploadService: { upload: vi.fn(), list: vi.fn() } }))
vi.mock("@/config/env", () => ({ env: { MAX_UPLOAD_BYTES: 100, MAX_UPLOAD_FILES: 3 } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

const fakeRow = (id: string): UploadedFile => ({
  id,
  projectId: A_CUID,
  storageKey: `projects/${A_CUID}/uploads/${id}.dxf`,
  originalName: "part.dxf",
  mimeType: "application/octet-stream",
  sizeBytes: 10,
  status: "UPLOADED",
  parseError: null,
  createdAt: new Date("2026-07-04T00:00:00.000Z"),
  updatedAt: new Date("2026-07-04T00:00:00.000Z"),
})

const getSession = vi.mocked(getServerSession)
const upload = vi.mocked(uploadService.upload)
const list = vi.mocked(uploadService.list)

const dxfFile = (name: string) =>
  new File([new TextEncoder().encode("0\nSECTION\n")], name, { type: "application/dxf" })

const postRequest = (
  parts: {
    projectId?: string
    files?: File[]
    extras?: [string, string][]
    contentLength?: number
  } = {},
) => {
  const form = new FormData()
  if (parts.projectId !== undefined) form.set("projectId", parts.projectId)
  for (const file of parts.files ?? []) form.append("files", file)
  for (const [k, v] of parts.extras ?? []) form.append(k, v)

  const headers = new Headers()
  if (parts.contentLength !== undefined) headers.set("content-length", String(parts.contentLength))

  return new Request("http://localhost/api/uploads", { method: "POST", body: form, headers })
}

const getRequest = (query = "") => new Request(`http://localhost/api/uploads${query}`)

beforeEach(() => {
  getSession.mockResolvedValue(authedSession)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe("POST /api/uploads", () => {
  it("returns 401 (JSON, not a redirect) when unauthenticated and never calls the service", async () => {
    getSession.mockResolvedValue(null)

    const res = await POST(postRequest({ projectId: A_CUID, files: [dxfFile("a.dxf")] }))
    const body = await res.json()

    expect(res.status).toBe(401)
    expect(body).toEqual({ error: "UNAUTHORIZED" })
    expect(upload).not.toHaveBeenCalled()
  })

  it("returns 400 for a missing/non-cuid projectId before touching the service", async () => {
    const res = await POST(postRequest({ projectId: "not-a-cuid", files: [dxfFile("a.dxf")] }))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body).toEqual({ error: "VALIDATION" })
    expect(upload).not.toHaveBeenCalled()
  })

  it("returns 413 when Content-Length exceeds the batch ceiling, before parsing", async () => {
    const res = await POST(
      postRequest({ projectId: A_CUID, files: [dxfFile("a.dxf")], contentLength: 100 * 3 + 1 }),
    )
    const body = await res.json()

    expect(res.status).toBe(413)
    expect(body).toEqual({ error: "PAYLOAD_TOO_LARGE" })
    expect(upload).not.toHaveBeenCalled()
  })

  it("returns 201 with the {uploaded, rejected} body when at least one file lands", async () => {
    upload.mockResolvedValue({
      ok: true,
      value: { uploaded: [{ id: "id_1", name: "a.dxf", sizeBytes: 10 }], rejected: [] },
    })

    const res = await POST(postRequest({ projectId: A_CUID, files: [dxfFile("a.dxf")] }))
    const body = await res.json()

    expect(res.status).toBe(201)
    expect(body).toEqual({ uploaded: [{ id: "id_1", name: "a.dxf", sizeBytes: 10 }], rejected: [] })
    expect(upload).toHaveBeenCalledWith("user_1", A_CUID, [
      { filename: "a.dxf", mimeType: "application/dxf", bytes: expect.any(Uint8Array) },
    ])
  })

  it("returns 200 with the batch body when every file was rejected (nothing created)", async () => {
    upload.mockResolvedValue({
      ok: true,
      value: { uploaded: [], rejected: [{ name: "a.txt", reason: "EXTENSION" }] },
    })

    const res = await POST(postRequest({ projectId: A_CUID, files: [dxfFile("a.txt")] }))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toEqual({ uploaded: [], rejected: [{ name: "a.txt", reason: "EXTENSION" }] })
  })

  it("returns 201 for a mixed batch (2 uploaded + 1 rejected), order preserved by the service", async () => {
    upload.mockResolvedValue({
      ok: true,
      value: {
        uploaded: [
          { id: "id_1", name: "first.dxf", sizeBytes: 10 },
          { id: "id_2", name: "third.dxf", sizeBytes: 10 },
        ],
        rejected: [{ name: "bad.txt", reason: "EXTENSION" }],
      },
    })

    const res = await POST(
      postRequest({
        projectId: A_CUID,
        files: [dxfFile("first.dxf"), dxfFile("bad.txt"), dxfFile("third.dxf")],
      }),
    )
    const body = await res.json()

    expect(res.status).toBe(201)
    expect(body.uploaded).toHaveLength(2)
    expect(body.rejected).toEqual([{ name: "bad.txt", reason: "EXTENSION" }])
  })

  it("ignores non-File entries under `files` and forwards only the real files", async () => {
    upload.mockResolvedValue({ ok: true, value: { uploaded: [], rejected: [] } })

    await POST(
      postRequest({
        projectId: A_CUID,
        files: [dxfFile("a.dxf")],
        extras: [["files", "a-stray-text-field"]],
      }),
    )

    expect(upload).toHaveBeenCalledWith("user_1", A_CUID, [
      { filename: "a.dxf", mimeType: "application/dxf", bytes: expect.any(Uint8Array) },
    ])
  })

  it("maps a foreign/missing project to 404 (no existence leak)", async () => {
    upload.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const res = await POST(postRequest({ projectId: A_CUID, files: [dxfFile("a.dxf")] }))
    const body = await res.json()

    expect(res.status).toBe(404)
    expect(body).toEqual({ error: "NOT_FOUND" })
  })

  it("maps an INTERNAL service error to 500 without leaking the cause", async () => {
    upload.mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL", cause: new Error("connect ECONNREFUSED secret-host:5432") },
    })

    const res = await POST(postRequest({ projectId: A_CUID, files: [dxfFile("a.dxf")] }))
    const body = await res.json()

    expect(res.status).toBe(500)
    expect(body).toEqual({ error: "INTERNAL" })
    expect(JSON.stringify(body)).not.toContain("ECONNREFUSED")
  })
})

describe("GET /api/uploads", () => {
  it("returns 401 when unauthenticated and never calls the service", async () => {
    getSession.mockResolvedValue(null)

    const res = await GET(getRequest(`?projectId=${A_CUID}`))

    expect(res.status).toBe(401)
    expect(list).not.toHaveBeenCalled()
  })

  it("returns 400 for a missing/non-cuid projectId before touching the service", async () => {
    const res = await GET(getRequest("?projectId=nope"))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body).toEqual({ error: "VALIDATION" })
    expect(list).not.toHaveBeenCalled()
  })

  it("returns 200 with the view list — newest first, and never the storageKey", async () => {
    list.mockResolvedValue({ ok: true, value: [fakeRow("id_1")] })

    const res = await GET(getRequest(`?projectId=${A_CUID}`))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.files).toEqual([
      {
        id: "id_1",
        name: "part.dxf",
        sizeBytes: 10,
        status: "UPLOADED",
        parseError: null,
        createdAt: "2026-07-04T00:00:00.000Z",
      },
    ])
    // storageKey stays internal; parseError (a user-safe token, FT-040 · R6) may cross.
    expect(JSON.stringify(body)).not.toContain("storageKey")
    expect(list).toHaveBeenCalledWith("user_1", A_CUID)
  })

  it("maps a foreign/missing project to 404", async () => {
    list.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const res = await GET(getRequest(`?projectId=${A_CUID}`))
    const body = await res.json()

    expect(res.status).toBe(404)
    expect(body).toEqual({ error: "NOT_FOUND" })
  })
})
