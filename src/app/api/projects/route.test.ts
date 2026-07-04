import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ServerSession } from "@/server/auth/session"
import { getServerSession } from "@/server/auth/session"
import type { Project } from "@/server/db"
import { projectService } from "@/server/di"

import { GET, POST } from "./route"

/**
 * Handler-level tests for the project collection route (FT-020 · R7). The route's real
 * responsibility is transport: authenticate → validate (real R3 schemas) → call the service →
 * map the `Result` via `http.ts`. The session + service seam is **mocked** (no DB), so this is
 * handler-level, not multi-component integration. The load-bearing assertions: unauth is a
 * JSON 401 (never a redirect), malformed input 400s before the service is touched, and an
 * `INTERNAL` fault never leaks its `cause` into the body.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({ projectService: { list: vi.fn(), create: vi.fn() } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

// A row as the repository returns it — the route serializes it as-is (R4: no DTO by design).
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
const list = vi.mocked(projectService.list)
const create = vi.mocked(projectService.create)

const getRequest = (query = "") => new Request(`http://localhost/api/projects${query}`)
const postRequest = (body: unknown, raw?: string) =>
  new Request("http://localhost/api/projects", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ?? JSON.stringify(body),
  })

beforeEach(() => {
  getSession.mockResolvedValue(authedSession)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe("GET /api/projects", () => {
  it("returns 200 with the service page and a JSON content-type", async () => {
    list.mockResolvedValue({ ok: true, value: { items: [fakeProject], nextCursor: "cursor_2" } })

    const res = await GET(getRequest("?filter=all&limit=5"))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("application/json")
    expect(body.nextCursor).toBe("cursor_2")
    expect(body.items).toHaveLength(1)
    expect(list).toHaveBeenCalledWith("user_1", { filter: "all", limit: 5 })
  })

  it("returns 401 (JSON, not a redirect) when unauthenticated and never calls the service", async () => {
    getSession.mockResolvedValue(null)

    const res = await GET(getRequest())
    const body = await res.json()

    expect(res.status).toBe(401)
    expect(body).toEqual({ error: "UNAUTHORIZED" })
    expect(list).not.toHaveBeenCalled()
  })

  it("returns 400 for a malformed query before touching the service", async () => {
    const res = await GET(getRequest("?limit=0"))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body).toEqual({ error: "VALIDATION" })
    expect(list).not.toHaveBeenCalled()
  })

  it("maps INVALID_CURSOR to 400 (route never scans the opaque cursor)", async () => {
    list.mockResolvedValue({ ok: false, error: { code: "INVALID_CURSOR" } })

    const res = await GET(getRequest("?cursor=tampered"))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body).toEqual({ error: "INVALID_CURSOR" })
  })

  it("maps an INTERNAL service error to 500 without leaking the cause", async () => {
    list.mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL", cause: new Error("connect ECONNREFUSED secret-host:5432") },
    })

    const res = await GET(getRequest())
    const body = await res.json()

    expect(res.status).toBe(500)
    expect(body).toEqual({ error: "INTERNAL" })
    expect(JSON.stringify(body)).not.toContain("ECONNREFUSED")
  })
})

describe("POST /api/projects", () => {
  it("returns 201 with the created project (current no-DTO contract) and forwards the session id", async () => {
    create.mockResolvedValue({ ok: true, value: fakeProject })

    const res = await POST(postRequest({ name: "Bracket batch" }))
    const body = await res.json()

    expect(res.status).toBe(201)
    expect(res.headers.get("content-type")).toContain("application/json")
    expect(create).toHaveBeenCalledWith("user_1", { name: "Bracket batch" })
    // Pins the current shape: the row is returned as-is — userId (the caller's own) and
    // deletedAt (null in scope) are present. A regression guard, not an omission check.
    expect(body.project).toMatchObject({
      id: A_CUID,
      name: "Bracket batch",
      status: "DRAFT",
      userId: "user_1",
      deletedAt: null,
    })
  })

  it("returns 401 when unauthenticated and never calls the service", async () => {
    getSession.mockResolvedValue(null)

    const res = await POST(postRequest({ name: "Bracket batch" }))

    expect(res.status).toBe(401)
    expect(create).not.toHaveBeenCalled()
  })

  it("returns 400 for an empty name before touching the service", async () => {
    const res = await POST(postRequest({ name: "   " }))
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body).toEqual({ error: "VALIDATION" })
    expect(create).not.toHaveBeenCalled()
  })

  it("returns 400 for a malformed JSON body (readJson swallows the parse error)", async () => {
    const res = await POST(postRequest(undefined, "{ not json"))

    expect(res.status).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })
})
