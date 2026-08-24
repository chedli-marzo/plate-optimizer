import { beforeEach, describe, expect, it, vi } from "vitest"

import type { NestingErrorCode, NestingResult } from "@/modules/nesting/services/nesting.service"
import { getServerSession } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { nestingService } from "@/server/di"
import { err, ok } from "@/server/result"

import { POST } from "./route"

/**
 * Handler-level tests for `POST /api/nesting` (FT-060 · R4). Transport only: authenticate → validate the
 * `{ projectId }` body → call the service → map the `Result`. Session + service are mocked (no DB). Load-
 * bearing: unauth is a JSON 401; a non-JSON body and a schema failure are two distinct 400 branches; a
 * run persists a resource → 201 + Location; every `NestingError` maps to its status; `cause` never leaks.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({ nestingService: { run: vi.fn() } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

const getSession = vi.mocked(getServerSession)
const run = vi.mocked(nestingService.run)

const result = { job: { id: "job_1" }, sheets: [] } as unknown as NestingResult

const postJson = (body: unknown) =>
  new Request("http://localhost/api/nesting", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

const postRaw = (raw: string) =>
  new Request("http://localhost/api/nesting", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: raw,
  })

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue(authedSession)
})

describe("POST /api/nesting", () => {
  it("returns 401 when unauthenticated (never calls the service)", async () => {
    getSession.mockResolvedValue(null)
    const res = await POST(postJson({ projectId: A_CUID }))
    expect(res.status).toBe(401)
    expect(run).not.toHaveBeenCalled()
  })

  it("400s a non-JSON body (request.json throws) — a distinct branch from schema failure", async () => {
    const res = await POST(postRaw("not json"))
    expect(res.status).toBe(400)
    expect(run).not.toHaveBeenCalled()
  })

  it("400s a well-formed body that fails the schema (non-cuid projectId)", async () => {
    const res = await POST(postJson({ projectId: "nope" }))
    expect(res.status).toBe(400)
    expect(run).not.toHaveBeenCalled()
  })

  it("returns 201 + Location + { job, sheets } on success", async () => {
    run.mockResolvedValue(ok(result))

    const res = await POST(postJson({ projectId: A_CUID }))

    expect(res.status).toBe(201)
    expect(res.headers.get("Location")).toBe("/api/nesting/job_1")
    // Mode defaults to FAST from the schema when the body omits it (FT-170).
    expect(run).toHaveBeenCalledWith("user_1", A_CUID, "FAST")
    expect(await res.json()).toEqual(result)
  })

  it.each([
    ["NOT_FOUND", 404],
    ["NOT_READY", 409],
    ["PART_TOO_LARGE", 422],
    ["TOO_COMPLEX", 413],
    ["INTERNAL", 500],
  ] as [NestingErrorCode, number][])("maps %s → %d and never leaks cause", async (code, status) => {
    run.mockResolvedValue(err({ code, cause: new Error("secret internal detail") }))

    const res = await POST(postJson({ projectId: A_CUID }))
    const body = await res.json()

    expect(res.status).toBe(status)
    expect(body).toEqual({ error: code })
    expect(JSON.stringify(body)).not.toContain("secret internal detail")
  })
})
