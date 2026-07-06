import { beforeEach, describe, expect, it, vi } from "vitest"

import { getServerSession } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { err, ok } from "@/server/result"
import { parseService } from "@/server/di"

import { GET } from "./route"

/**
 * Handler-level tests for `GET /api/parts` (FT-040 · R5). Transport only: authenticate → validate the
 * exclusive-or scope → call the service → map. `?fileId=` → detected, `?projectId=` → confirmed; both
 * or neither → 400. Session + service mocked.
 */

vi.mock("@/server/auth/session", () => ({ getServerSession: vi.fn() }))
vi.mock("@/server/di", () => ({ parseService: { listDetected: vi.fn(), listConfirmed: vi.fn() } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const A_CUID = "clh1234567890abcdefghijkl"
const B_CUID = "clh0000000000abcdefghijkl"

const getSession = vi.mocked(getServerSession)
const listDetected = vi.mocked(parseService.listDetected)
const listConfirmed = vi.mocked(parseService.listConfirmed)

const get = (query: string) => GET(new Request(`http://localhost/api/parts${query}`))

beforeEach(() => {
  vi.clearAllMocks()
  getSession.mockResolvedValue(authedSession)
})

describe("GET /api/parts", () => {
  it("returns 401 when unauthenticated", async () => {
    getSession.mockResolvedValue(null)
    const res = await get(`?fileId=${A_CUID}`)
    expect(res.status).toBe(401)
  })

  it("400s when both params are present", async () => {
    const res = await get(`?fileId=${A_CUID}&projectId=${B_CUID}`)
    expect(res.status).toBe(400)
    expect(listDetected).not.toHaveBeenCalled()
    expect(listConfirmed).not.toHaveBeenCalled()
  })

  it("400s when neither param is present", async () => {
    const res = await get("")
    expect(res.status).toBe(400)
  })

  it("lists detected parts for ?fileId= and returns { detected }", async () => {
    listDetected.mockResolvedValue(ok([]))
    const res = await get(`?fileId=${A_CUID}`)
    expect(res.status).toBe(200)
    expect(listDetected).toHaveBeenCalledWith("user_1", A_CUID)
    expect(await res.json()).toEqual({ detected: [] })
  })

  it("lists confirmed parts for ?projectId= and returns { confirmed }", async () => {
    listConfirmed.mockResolvedValue(ok([]))
    const res = await get(`?projectId=${A_CUID}`)
    expect(res.status).toBe(200)
    expect(listConfirmed).toHaveBeenCalledWith("user_1", A_CUID)
    expect(await res.json()).toEqual({ confirmed: [] })
  })

  it("maps a service NOT_FOUND → 404 without leaking cause", async () => {
    listDetected.mockResolvedValue(err({ code: "NOT_FOUND", cause: new Error("secret") }))
    const res = await get(`?fileId=${A_CUID}`)
    const body = await res.json()
    expect(res.status).toBe(404)
    expect(body).toEqual({ error: "NOT_FOUND" })
    expect(JSON.stringify(body)).not.toContain("secret")
  })
})
