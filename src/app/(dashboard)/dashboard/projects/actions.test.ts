import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ServerSession } from "@/server/auth/session"
import { requireUser } from "@/server/auth/session"
import { projectService } from "@/server/di"
import { revalidatePath } from "next/cache"

import {
  archiveProjectAction,
  createProjectAction,
  deleteProjectAction,
  loadMoreProjectsAction,
  renameProjectAction,
  restoreProjectAction,
} from "./actions"

/**
 * Action-layer tests for the project Server Actions (FT-020 · R4 · C3). App glue only:
 * authenticate (`requireUser`), validate (shared R3 Zod), delegate to `projectService`,
 * revalidate. The service + framework seams are mocked (no DB); validation + error mapping
 * run for real, so client/action drift is caught here. The load-bearing assertion is that
 * every action forwards the **session** user id — never a client-supplied one.
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("@/server/di", () => ({
  projectService: {
    create: vi.fn(),
    list: vi.fn(),
    rename: vi.fn(),
    archive: vi.fn(),
    restore: vi.fn(),
    delete: vi.fn(),
  },
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

const requireUserMock = vi.mocked(requireUser)
const create = vi.mocked(projectService.create)
const list = vi.mocked(projectService.list)
const rename = vi.mocked(projectService.rename)
const archive = vi.mocked(projectService.archive)
const restore = vi.mocked(projectService.restore)
const del = vi.mocked(projectService.delete)
const revalidate = vi.mocked(revalidatePath)

beforeEach(() => {
  requireUserMock.mockResolvedValue(authedSession)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe("createProjectAction", () => {
  it("propagates the requireUser redirect when unauthenticated (not swallowed)", async () => {
    requireUserMock.mockRejectedValueOnce(new Error("NEXT_REDIRECT"))

    await expect(createProjectAction({ name: "Bracket batch" })).rejects.toThrow("NEXT_REDIRECT")
    expect(create).not.toHaveBeenCalled()
  })

  it("short-circuits on an invalid name before calling the service", async () => {
    const result = await createProjectAction({ name: "   " })

    expect(result).toEqual({ ok: false, error: "validation.nameRequired" })
    expect(create).not.toHaveBeenCalled()
  })

  it("forwards the session user id (never a client value) and returns the new id", async () => {
    create.mockResolvedValue({ ok: true, value: { id: "proj_new" } as never })

    const result = await createProjectAction({ name: "Bracket batch" })

    expect(create).toHaveBeenCalledWith("user_1", { name: "Bracket batch" })
    expect(result).toEqual({ ok: true, id: "proj_new" })
    expect(revalidate).toHaveBeenCalledWith("/dashboard/projects")
  })

  it("maps a service error to an i18n key and does not revalidate", async () => {
    create.mockResolvedValue({ ok: false, error: { code: "INTERNAL" } })

    const result = await createProjectAction({ name: "Bracket batch" })

    expect(result).toEqual({ ok: false, error: "errors.generic" })
    expect(revalidate).not.toHaveBeenCalled()
  })
})

describe("renameProjectAction", () => {
  it("rejects a non-cuid id before calling the service", async () => {
    const result = await renameProjectAction({ id: "not-a-cuid", name: "New name" })

    expect(result.ok).toBe(false)
    expect(rename).not.toHaveBeenCalled()
  })

  it("renames with the session user id and revalidates on success", async () => {
    rename.mockResolvedValue({ ok: true, value: undefined })

    const result = await renameProjectAction({ id: A_CUID, name: "New name" })

    expect(rename).toHaveBeenCalledWith("user_1", A_CUID, "New name")
    expect(result).toEqual({ ok: true })
    expect(revalidate).toHaveBeenCalledWith("/dashboard/projects")
    // R6: rename also revalidates the project's own detail segment (overview refresh).
    expect(revalidate).toHaveBeenCalledWith(`/dashboard/projects/${A_CUID}`)
  })

  it("maps a NOT_FOUND (foreign/missing) to its i18n key", async () => {
    rename.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const result = await renameProjectAction({ id: A_CUID, name: "New name" })

    expect(result).toEqual({ ok: false, error: "errors.notFound" })
  })
})

describe("archive / restore / delete", () => {
  const cases = [
    { name: "archive", action: archiveProjectAction, mock: archive, revalidatesDetail: true },
    { name: "restore", action: restoreProjectAction, mock: restore, revalidatesDetail: true },
    { name: "delete", action: deleteProjectAction, mock: del, revalidatesDetail: false },
  ] as const

  for (const { name, action, mock, revalidatesDetail } of cases) {
    it(`${name}: calls the service with the session user id and revalidates`, async () => {
      mock.mockResolvedValue({ ok: true, value: undefined })

      const result = await action({ id: A_CUID })

      expect(mock).toHaveBeenCalledWith("user_1", A_CUID)
      expect(result).toEqual({ ok: true })
      expect(revalidate).toHaveBeenCalledWith("/dashboard/projects")
      // R6: archive/restore refresh the detail segment; delete navigates away, so it doesn't.
      const detailCall = revalidate.mock.calls.some(([p]) => p === `/dashboard/projects/${A_CUID}`)
      expect(detailCall).toBe(revalidatesDetail)
    })

    it(`${name}: maps an INVALID_LIFECYCLE error to its key and does not revalidate`, async () => {
      mock.mockResolvedValue({ ok: false, error: { code: "INVALID_LIFECYCLE" } })

      const result = await action({ id: A_CUID })

      expect(result).toEqual({ ok: false, error: "errors.invalidLifecycle" })
      expect(revalidate).not.toHaveBeenCalled()
    })

    it(`${name}: rejects a non-cuid id before the service`, async () => {
      const result = await action({ id: "bad" })

      expect(result.ok).toBe(false)
      expect(mock).not.toHaveBeenCalled()
    })
  }
})

describe("loadMoreProjectsAction", () => {
  const input = { filter: "active", cursor: "cursor_1", limit: 10 } as const

  it("short-circuits on an invalid query before calling the service", async () => {
    const result = await loadMoreProjectsAction({ ...input, limit: 0 })

    expect(result).toEqual({ ok: false, error: "validation.limitInvalid" })
    expect(list).not.toHaveBeenCalled()
  })

  it("forwards the session user id and the parsed query, returning the page", async () => {
    list.mockResolvedValue({ ok: true, value: { items: [], nextCursor: "cursor_2" } })

    const result = await loadMoreProjectsAction(input)

    expect(list).toHaveBeenCalledWith("user_1", { filter: "active", cursor: "cursor_1", limit: 10 })
    expect(result).toEqual({ ok: true, items: [], nextCursor: "cursor_2" })
  })

  it("maps a service error to an i18n key", async () => {
    list.mockResolvedValue({ ok: false, error: { code: "INVALID_CURSOR" } })

    const result = await loadMoreProjectsAction(input)

    expect(result).toEqual({ ok: false, error: "errors.invalidCursor" })
  })

  it("turns an unexpected throw into the generic key", async () => {
    list.mockRejectedValue(new Error("boom"))

    const result = await loadMoreProjectsAction(input)

    expect(result).toEqual({ ok: false, error: "errors.generic" })
  })
})
