import { beforeEach, describe, expect, it, vi } from "vitest"

// Control the DB check without a real database.
vi.mock("@/server/db", () => ({ checkDatabaseConnection: vi.fn() }))
// Silence the Pino logger (the 503 path logs the error).
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

import { checkDatabaseConnection } from "@/server/db"

import { GET } from "./route"

const mockCheck = vi.mocked(checkDatabaseConnection)
const request = () => new Request("http://localhost/api/health")

beforeEach(() => vi.clearAllMocks())

describe("GET /api/health", () => {
  it("returns 200 + connected when the DB is reachable", async () => {
    mockCheck.mockResolvedValue({ ok: true, value: undefined })

    const res = await GET(request())
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toMatchObject({ status: "ok", database: "connected" })
    expect(body.version).toBeTruthy()
    expect(typeof body.timestamp).toBe("string")
    expect(res.headers.get("cache-control")).toBe("no-store")
  })

  it("returns 503 + degraded when the DB is unreachable, leaking no error", async () => {
    mockCheck.mockResolvedValue({
      ok: false,
      error: {
        code: "CONNECTION",
        message: "The database is unreachable.",
        cause: new Error("connect ECONNREFUSED secret-host:5432"),
      },
    })

    const res = await GET(request())
    const body = await res.json()

    expect(res.status).toBe(503)
    expect(body).toMatchObject({ status: "degraded", database: "unreachable" })
    expect(res.headers.get("cache-control")).toBe("no-store")
    // No DB error / cause leaked into the response body.
    expect(body.error).toBeUndefined()
    expect(JSON.stringify(body)).not.toContain("ECONNREFUSED")
  })
})
