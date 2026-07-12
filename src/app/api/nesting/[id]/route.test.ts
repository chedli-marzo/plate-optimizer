import { beforeEach, describe, expect, it, vi } from "vitest"

import type { NestingErrorCode, NestingResult } from "@/modules/nesting/services/nesting.service"
import { getServerSession } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { nestingService } from "@/server/di"
import { err, ok } from "@/server/result"

import { GET } from "./route"

/**
 * Handler-level tests for `GET /api/nesting/[id]` (FT-060 · R4). Transport only: authenticate → validate
 * the `{ id }` path param → call `getJob` → map the `Result`. Session + service mocked. A foreign/missing
 * job surfaces as 404 (non-enumerating). Pins Next 16's `params` Promise being awaited.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({ nestingService: { getJob: vi.fn() } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

const getSession = vi.mocked(getServerSession)
const getJob = vi.mocked(nestingService.getJob)

const result = { job: { id: A_CUID }, sheets: [] } as unknown as NestingResult

const request = () => new Request("http://localhost/api/nesting/x")
// `params` is a Promise in Next 16 — the handler awaits it. Pass one so that path is exercised.
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue(authedSession)
})

describe("GET /api/nesting/[id]", () => {
  it("returns 401 when unauthenticated (never calls the service)", async () => {
    getSession.mockResolvedValue(null)
    const res = await GET(request(), ctx(A_CUID))
    expect(res.status).toBe(401)
    expect(getJob).not.toHaveBeenCalled()
  })

  it("400s a malformed id (non-cuid)", async () => {
    const res = await GET(request(), ctx("not-a-cuid"))
    expect(res.status).toBe(400)
    expect(getJob).not.toHaveBeenCalled()
  })

  it("returns 200 with { job, sheets } on success", async () => {
    getJob.mockResolvedValue(ok(result))

    const res = await GET(request(), ctx(A_CUID))

    expect(res.status).toBe(200)
    expect(getJob).toHaveBeenCalledWith("user_1", A_CUID)
    expect(await res.json()).toEqual(result)
  })

  it.each([
    ["NOT_FOUND", 404],
    ["INTERNAL", 500],
  ] as [NestingErrorCode, number][])("maps %s → %d and never leaks cause", async (code, status) => {
    getJob.mockResolvedValue(err({ code, cause: new Error("secret internal detail") }))

    const res = await GET(request(), ctx(A_CUID))
    const body = await res.json()

    expect(res.status).toBe(status)
    expect(body).toEqual({ error: code })
    expect(JSON.stringify(body)).not.toContain("secret internal detail")
  })
})
