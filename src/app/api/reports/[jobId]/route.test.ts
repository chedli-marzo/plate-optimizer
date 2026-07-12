import { beforeEach, describe, expect, it, vi } from "vitest"

import { getServerSession } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { reportService } from "@/server/di"
import { err, ok } from "@/server/result"

import { GET } from "./route"

/**
 * Handler-level tests for `GET /api/reports/[jobId]` (FT-080 · R2). Transport only: authenticate →
 * validate the `{ jobId }` param → build labels → call `generate` → map the `Result`. Session, service,
 * and `getTranslations` mocked. A foreign/missing job → 404 (non-enumerating); a non-`DONE` job → 409;
 * success streams `application/pdf`.
 */
vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({ reportService: { generate: vi.fn() } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"
const getSession = vi.mocked(getServerSession)
const generate = vi.mocked(reportService.generate)

const request = () => new Request("http://localhost/api/reports/x")
const ctx = (jobId: string) => ({ params: Promise.resolve({ jobId }) })

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue(authedSession)
})

describe("GET /api/reports/[jobId]", () => {
  it("returns 401 when unauthenticated (never calls the service)", async () => {
    getSession.mockResolvedValue(null)
    const res = await GET(request(), ctx(A_CUID))
    expect(res.status).toBe(401)
    expect(generate).not.toHaveBeenCalled()
  })

  it("400s a malformed jobId (non-cuid)", async () => {
    const res = await GET(request(), ctx("not-a-cuid"))
    expect(res.status).toBe(400)
    expect(generate).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND → 404 (foreign/missing job)", async () => {
    generate.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await GET(request(), ctx(A_CUID))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: "NOT_FOUND" })
  })

  it("maps NOT_READY → 409 (job not DONE)", async () => {
    generate.mockResolvedValue(err({ code: "NOT_READY" }))
    const res = await GET(request(), ctx(A_CUID))
    expect(res.status).toBe(409)
  })

  it("streams application/pdf inline (opens in a new tab) on success", async () => {
    generate.mockResolvedValue(
      ok({ body: Buffer.from("%PDF-1.7 fake"), filename: "report-bracket-clh12345.pdf" }),
    )
    const res = await GET(request(), ctx(A_CUID))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/pdf")
    expect(res.headers.get("content-disposition")).toContain('inline; filename="report-')
    const body = Buffer.from(await res.arrayBuffer())
    expect(body.subarray(0, 5).toString()).toBe("%PDF-")
    expect(generate).toHaveBeenCalledWith("user_1", A_CUID, expect.any(Object))
  })
})
