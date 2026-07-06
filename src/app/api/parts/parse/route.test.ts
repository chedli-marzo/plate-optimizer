import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ParseWarning } from "@/modules/parts/domain/parsed-drawing"
import type { PartErrorCode } from "@/modules/parts/services/parse.service"
import { getServerSession } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { err, ok } from "@/server/result"
import { parseService } from "@/server/di"

import { POST } from "./route"

/**
 * Handler-level tests for `POST /api/parts/parse` (FT-040 · R5). Transport only: authenticate →
 * validate the `{ fileId }` body → call the service → map the `Result`. Session + service are mocked
 * (no DB, no storage). Load-bearing: unauth is a JSON 401; a non-JSON body and a schema failure are two
 * distinct 400 branches; every `PartError` maps to its presentation status; `cause` never leaks.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({ parseService: { parse: vi.fn() } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

const getSession = vi.mocked(getServerSession)
const parse = vi.mocked(parseService.parse)

const postJson = (body: unknown) =>
  new Request("http://localhost/api/parts/parse", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

const postRaw = (raw: string) =>
  new Request("http://localhost/api/parts/parse", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: raw,
  })

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue(authedSession)
})

describe("POST /api/parts/parse", () => {
  it("returns 401 when unauthenticated (never calls the service)", async () => {
    getSession.mockResolvedValue(null)
    const res = await POST(postJson({ fileId: A_CUID }))
    expect(res.status).toBe(401)
    expect(parse).not.toHaveBeenCalled()
  })

  it("400s a non-JSON body (request.json throws) — a distinct branch from schema failure", async () => {
    const res = await POST(postRaw("not json"))
    expect(res.status).toBe(400)
    expect(parse).not.toHaveBeenCalled()
  })

  it("400s a well-formed body that fails the schema (non-cuid fileId)", async () => {
    const res = await POST(postJson({ fileId: "nope" }))
    expect(res.status).toBe(400)
    expect(parse).not.toHaveBeenCalled()
  })

  it("returns 200 with { detected, warnings } on success", async () => {
    const warnings: ParseWarning[] = [
      { code: "UNSUPPORTED_ENTITY", entityType: "LINE", handle: "9F" },
    ]
    parse.mockResolvedValue(ok({ detected: [], warnings }))

    const res = await POST(postJson({ fileId: A_CUID }))

    expect(res.status).toBe(200)
    expect(parse).toHaveBeenCalledWith("user_1", A_CUID)
    expect(await res.json()).toEqual({ detected: [], warnings })
  })

  it.each([
    ["NOT_FOUND", 404],
    ["ALREADY_PARSING", 409],
    ["PARSE_FAILED", 422],
    ["TOO_COMPLEX", 413],
    ["INTERNAL", 500],
  ] as [PartErrorCode, number][])("maps %s → %d and never leaks cause", async (code, status) => {
    parse.mockResolvedValue(err({ code, cause: new Error("secret internal detail") }))

    const res = await POST(postJson({ fileId: A_CUID }))
    const body = await res.json()

    expect(res.status).toBe(status)
    expect(body).toEqual({ error: code })
    expect(JSON.stringify(body)).not.toContain("secret internal detail")
  })
})
