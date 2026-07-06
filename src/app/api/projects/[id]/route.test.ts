import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ServerSession } from "@/server/auth/session"
import { getServerSession } from "@/server/auth/session"
import type { Project } from "@/server/db"
import { projectService } from "@/server/di"

import { DELETE, GET, PATCH } from "./route"

/**
 * Handler-level tests for the single-project route (FT-020 · R7). Same seam as the collection
 * route (session + service mocked). The load-bearing assertion is **foreign / missing id →
 * 404** (the service maps ownership absence to `NOT_FOUND`; the route never distinguishes), so
 * cross-tenant access is non-enumerating. Also pins Next 16's `params` Promise being awaited
 * and the 204 mutations returning an empty body.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({
  projectService: { get: vi.fn(), rename: vi.fn(), delete: vi.fn() },
}))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

const fakeProject: Project = {
  id: A_CUID,
  userId: "user_1",
  name: "Bracket batch",
  status: "DRAFT",
  archivedAt: null,
  deletedAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-02T00:00:00.000Z"),
}

const getSession = vi.mocked(getServerSession)
const get = vi.mocked(projectService.get)
const rename = vi.mocked(projectService.rename)
const del = vi.mocked(projectService.delete)

// `params` is a Promise in Next 16 — the handler awaits it. Pass one so that path is exercised.
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const request = (body?: unknown) =>
  new Request(`http://localhost/api/projects/${A_CUID}`, {
    // Method is irrelevant to the handlers (they read the body via readJson); a body needs a
    // non-GET method or the Request constructor throws.
    method: body === undefined ? "GET" : "PATCH",
    ...(body === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  })

beforeEach(() => {
  getSession.mockResolvedValue(authedSession)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe("GET /api/projects/[id]", () => {
  it("returns 200 with the project (current no-DTO contract) and a JSON content-type", async () => {
    get.mockResolvedValue({ ok: true, value: fakeProject })

    const res = await GET(request(), ctx(A_CUID))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("application/json")
    expect(get).toHaveBeenCalledWith("user_1", A_CUID)
    expect(body.project).toMatchObject({ id: A_CUID, userId: "user_1", deletedAt: null })
  })

  it("returns 404 for a foreign / missing id (non-enumerating: no existence leak)", async () => {
    get.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const res = await GET(request(), ctx(A_CUID))
    const body = await res.json()

    expect(res.status).toBe(404)
    expect(body).toEqual({ error: "NOT_FOUND" })
  })

  it("returns 400 for a non-cuid id before touching the service", async () => {
    const res = await GET(request(), ctx("not-a-cuid"))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body).toEqual({ error: "VALIDATION" })
    expect(get).not.toHaveBeenCalled()
  })

  it("returns 401 when unauthenticated and never calls the service", async () => {
    getSession.mockResolvedValue(null)

    const res = await GET(request(), ctx(A_CUID))

    expect(res.status).toBe(401)
    expect(get).not.toHaveBeenCalled()
  })
})

describe("PATCH /api/projects/[id]", () => {
  it("returns 204 with an empty body on a successful rename", async () => {
    rename.mockResolvedValue({ ok: true, value: undefined })

    const res = await PATCH(request({ name: "New name" }), ctx(A_CUID))

    expect(res.status).toBe(204)
    expect(await res.text()).toBe("")
    expect(rename).toHaveBeenCalledWith("user_1", A_CUID, "New name")
  })

  it("returns 400 for an empty name before touching the service", async () => {
    const res = await PATCH(request({ name: "   " }), ctx(A_CUID))

    expect(res.status).toBe(400)
    expect(rename).not.toHaveBeenCalled()
  })

  it("returns 404 for a foreign / missing id", async () => {
    rename.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const res = await PATCH(request({ name: "New name" }), ctx(A_CUID))

    expect(res.status).toBe(404)
  })
})

describe("DELETE /api/projects/[id]", () => {
  it("returns 204 with an empty body on a successful delete", async () => {
    del.mockResolvedValue({ ok: true, value: undefined })

    const res = await DELETE(request(), ctx(A_CUID))

    expect(res.status).toBe(204)
    expect(await res.text()).toBe("")
    expect(del).toHaveBeenCalledWith("user_1", A_CUID)
  })

  it("returns 404 for a foreign / missing id", async () => {
    del.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } })

    const res = await DELETE(request(), ctx(A_CUID))

    expect(res.status).toBe(404)
  })
})
