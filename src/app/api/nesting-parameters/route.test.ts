import { beforeEach, describe, expect, it, vi } from "vitest"

import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting"
import type { NestingParamsErrorCode } from "@/modules/nesting"
import { getServerSession } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { err, ok } from "@/server/result"
import { nestingParametersService } from "@/server/di"

import { GET, PUT } from "./route"

/**
 * Handler-level tests for `GET`/`PUT /api/nesting-parameters` (FT-050 · R3). Transport only:
 * authenticate → validate → call the service → map the `Result`. Session + service are mocked (no DB).
 * Load-bearing: unauth is a JSON 401; on PUT a non-JSON body and a schema failure are two distinct 400
 * branches; every `NestingParamsError` maps to its presentation status; `cause` never leaks.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({
  nestingParametersService: { getForProject: vi.fn(), saveForProject: vi.fn() },
}))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"

const getSession = vi.mocked(getServerSession)
const getForProject = vi.mocked(nestingParametersService.getForProject)
const saveForProject = vi.mocked(nestingParametersService.saveForProject)

const getReq = (query: string) => new Request(`http://localhost/api/nesting-parameters${query}`)

const putJson = (body: unknown) =>
  new Request("http://localhost/api/nesting-parameters", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

const putRaw = (raw: string) =>
  new Request("http://localhost/api/nesting-parameters", {
    method: "PUT",
    headers: { "content-type": "text/plain" },
    body: raw,
  })

const validBody = { projectId: A_CUID, ...DEFAULT_NESTING_PARAMETERS }

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue(authedSession)
})

describe("GET /api/nesting-parameters", () => {
  it("returns 401 when unauthenticated (never calls the service)", async () => {
    getSession.mockResolvedValue(null)
    const res = await GET(getReq(`?projectId=${A_CUID}`))
    expect(res.status).toBe(401)
    expect(getForProject).not.toHaveBeenCalled()
  })

  it("400s a missing/bad projectId", async () => {
    const res = await GET(getReq("?projectId=nope"))
    expect(res.status).toBe(400)
    expect(getForProject).not.toHaveBeenCalled()
  })

  it("returns 200 with { parameters } (defaults when unsaved)", async () => {
    getForProject.mockResolvedValue(ok(DEFAULT_NESTING_PARAMETERS))

    const res = await GET(getReq(`?projectId=${A_CUID}`))

    expect(res.status).toBe(200)
    expect(getForProject).toHaveBeenCalledWith("user_1", A_CUID)
    expect(await res.json()).toEqual({ parameters: DEFAULT_NESTING_PARAMETERS })
  })

  it("maps a service NOT_FOUND to 404", async () => {
    getForProject.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await GET(getReq(`?projectId=${A_CUID}`))
    expect(res.status).toBe(404)
  })
})

describe("PUT /api/nesting-parameters", () => {
  it("returns 401 when unauthenticated (never calls the service)", async () => {
    getSession.mockResolvedValue(null)
    const res = await PUT(putJson(validBody))
    expect(res.status).toBe(401)
    expect(saveForProject).not.toHaveBeenCalled()
  })

  it("400s a non-JSON body (request.json throws) — distinct from schema failure", async () => {
    const res = await PUT(putRaw("not json"))
    expect(res.status).toBe(400)
    expect(saveForProject).not.toHaveBeenCalled()
  })

  it("400s a body with a bad projectId scope", async () => {
    const res = await PUT(putJson({ ...DEFAULT_NESTING_PARAMETERS, projectId: "nope" }))
    expect(res.status).toBe(400)
    expect(saveForProject).not.toHaveBeenCalled()
  })

  it("returns 200 with { parameters } on success", async () => {
    saveForProject.mockResolvedValue(ok(DEFAULT_NESTING_PARAMETERS))

    const res = await PUT(putJson(validBody))

    expect(res.status).toBe(200)
    expect(saveForProject).toHaveBeenCalledWith("user_1", A_CUID, validBody)
    expect(await res.json()).toEqual({ parameters: DEFAULT_NESTING_PARAMETERS })
  })

  it.each([
    ["NOT_FOUND", 404],
    ["INVALID_FIELDS", 400],
    ["INTERNAL", 500],
  ] as [NestingParamsErrorCode, number][])(
    "maps %s → %d and never leaks cause",
    async (code, status) => {
      saveForProject.mockResolvedValue(err({ code, cause: new Error("secret internal detail") }))

      const res = await PUT(putJson(validBody))
      const body = await res.json()

      expect(res.status).toBe(status)
      expect(body).toEqual({ error: code })
      expect(JSON.stringify(body)).not.toContain("secret internal detail")
    },
  )
})
