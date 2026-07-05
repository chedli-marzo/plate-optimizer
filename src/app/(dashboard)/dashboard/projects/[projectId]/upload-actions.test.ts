import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { revalidatePath } from "next/cache"

import type { ServerSession } from "@/server/auth/session"
import { requireUser } from "@/server/auth/session"
import { uploadService } from "@/server/di"

import { deleteUploadedFileAction, uploadFilesAction } from "./upload-actions"

/**
 * Action-layer tests for the upload Server Actions (FT-030 · R5 · C2). App glue only:
 * authenticate (`requireUser`), validate (real R3 `projectIdParamSchema`), delegate to
 * `uploadService`, revalidate. The service + framework seams are mocked (no DB, no storage);
 * validation + error-key mapping run for real. Load-bearing assertions: the **session** user id is
 * forwarded (never a client value); a service error becomes its i18n key; a throw becomes
 * `errors.generic`; success revalidates the project detail.
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("@/server/di", () => ({ uploadService: { upload: vi.fn(), delete: vi.fn() } }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"
const DETAIL = `/dashboard/projects/${A_CUID}`

const requireUserMock = vi.mocked(requireUser)
const upload = vi.mocked(uploadService.upload)
const del = vi.mocked(uploadService.delete)
const revalidate = vi.mocked(revalidatePath)

const formWith = (...files: File[]) => {
  const form = new FormData()
  for (const file of files) form.append("files", file)
  return form
}

const dxfFile = (name: string) =>
  new File([new TextEncoder().encode("0\nSECTION\n")], name, { type: "application/dxf" })

beforeEach(() => {
  requireUserMock.mockResolvedValue(authedSession)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe("uploadFilesAction", () => {
  it("propagates the requireUser redirect when unauthenticated (not swallowed)", async () => {
    requireUserMock.mockRejectedValueOnce(new Error("NEXT_REDIRECT"))

    await expect(uploadFilesAction(A_CUID, formWith(dxfFile("a.dxf")))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(upload).not.toHaveBeenCalled()
  })

  it("short-circuits on a non-cuid projectId before calling the service", async () => {
    const res = await uploadFilesAction("not-a-cuid", formWith(dxfFile("a.dxf")))

    expect(res).toEqual({ ok: false, error: "validation.projectIdInvalid" })
    expect(upload).not.toHaveBeenCalled()
  })

  it("forwards the session user id and returns the batch result on success", async () => {
    const value = {
      uploaded: [{ id: "id_1", name: "a.dxf", sizeBytes: 10 }],
      rejected: [{ name: "b.txt", reason: "EXTENSION" as const }],
    }
    upload.mockResolvedValue({ ok: true, value })

    const res = await uploadFilesAction(A_CUID, formWith(dxfFile("a.dxf"), dxfFile("b.txt")))

    expect(res).toEqual({ ok: true, result: value })
    expect(upload).toHaveBeenCalledWith("user_1", A_CUID, [
      { filename: "a.dxf", mimeType: "application/dxf", bytes: expect.any(Uint8Array) },
      { filename: "b.txt", mimeType: "application/dxf", bytes: expect.any(Uint8Array) },
    ])
    expect(revalidate).toHaveBeenCalledWith(DETAIL)
  })

  it("ignores non-File entries under `files`", async () => {
    upload.mockResolvedValue({ ok: true, value: { uploaded: [], rejected: [] } })
    const form = formWith(dxfFile("a.dxf"))
    form.append("files", "a-stray-text-field")

    await uploadFilesAction(A_CUID, form)

    expect(upload).toHaveBeenCalledWith("user_1", A_CUID, [
      { filename: "a.dxf", mimeType: "application/dxf", bytes: expect.any(Uint8Array) },
    ])
  })

  it("maps a service error to its i18n key and does not revalidate", async () => {
    upload.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const res = await uploadFilesAction(A_CUID, formWith(dxfFile("a.dxf")))

    expect(res).toEqual({ ok: false, error: "errors.notFound" })
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("turns an unexpected throw into errors.generic", async () => {
    upload.mockRejectedValue(new Error("boom"))

    const res = await uploadFilesAction(A_CUID, formWith(dxfFile("a.dxf")))

    expect(res).toEqual({ ok: false, error: "errors.generic" })
  })
})

describe("deleteUploadedFileAction", () => {
  it("forwards the session user id, deletes, and revalidates the detail", async () => {
    del.mockResolvedValue({ ok: true, value: undefined })

    const res = await deleteUploadedFileAction(A_CUID, "file_1")

    expect(res).toEqual({ ok: true })
    expect(del).toHaveBeenCalledWith("user_1", A_CUID, "file_1")
    expect(revalidate).toHaveBeenCalledWith(DETAIL)
  })

  it("short-circuits on a non-cuid projectId before calling the service", async () => {
    const res = await deleteUploadedFileAction("nope", "file_1")

    expect(res).toEqual({ ok: false, error: "validation.projectIdInvalid" })
    expect(del).not.toHaveBeenCalled()
  })

  it("maps a foreign/missing file to errors.notFound", async () => {
    del.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const res = await deleteUploadedFileAction(A_CUID, "file_1")

    expect(res).toEqual({ ok: false, error: "errors.notFound" })
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("turns an unexpected throw into errors.generic", async () => {
    del.mockRejectedValue(new Error("boom"))

    const res = await deleteUploadedFileAction(A_CUID, "file_1")

    expect(res).toEqual({ ok: false, error: "errors.generic" })
  })
})
