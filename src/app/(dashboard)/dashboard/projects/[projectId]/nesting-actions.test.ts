import { revalidatePath } from "next/cache"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { NestingResult } from "@/modules/nesting/services/nesting.service"
import { requireUser } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { nestingService } from "@/server/di"
import { err, ok } from "@/server/result"

import { runNestingAction } from "./nesting-actions"

/**
 * Server Action tests for the nesting dashboard trigger (FT-060 · R4 · C2). App-glue: `requireUser` →
 * validate → `nestingService.run` → map → `revalidatePath`. Session + service + `revalidatePath` mocked.
 * Load-bearing: a Zod failure returns a `validation.*` key (service not called); a service `NestingError`
 * returns its `errors.*` key; success revalidates the project detail; the service gets the session user.
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))
vi.mock("@/server/di", () => ({ nestingService: { run: vi.fn() } }))

const session = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const PROJECT_ID = "clh1234567890abcdefghijkl"

const result = { job: { id: "job_1" }, sheets: [] } as unknown as NestingResult

const requireUserMock = vi.mocked(requireUser)
const run = vi.mocked(nestingService.run)
const revalidate = vi.mocked(revalidatePath)

beforeEach(() => {
  vi.clearAllMocks()
  requireUserMock.mockResolvedValue(session)
})

describe("runNestingAction", () => {
  it("validation failure → a validation.* key, service not called", async () => {
    const res = await runNestingAction({ projectId: "nope" })
    expect(res).toEqual({ ok: false, error: { key: "validation.idInvalid" } })
    expect(run).not.toHaveBeenCalled()
  })

  it("service NestingError → its errors.* key", async () => {
    run.mockResolvedValue(err({ code: "NOT_READY" }))

    const res = await runNestingAction({ projectId: PROJECT_ID })

    expect(res).toEqual({ ok: false, error: { key: "errors.notReady" } })
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("MIXED_MATERIAL_THICKNESS → key + the enumerated stock groups as an ICU param", async () => {
    run.mockResolvedValue(
      err({
        code: "MIXED_MATERIAL_THICKNESS",
        stockGroups: [
          { material: "Aluminium", thickness: 3 },
          { material: "Steel", thickness: 6 },
        ],
      }),
    )

    const res = await runNestingAction({ projectId: PROJECT_ID })

    expect(res).toEqual({
      ok: false,
      error: {
        key: "errors.mixedMaterialThickness",
        params: { groups: "Aluminium 3 mm, Steel 6 mm" },
      },
    })
  })

  it("success → { ok, job, sheets }, revalidates the project detail, passes the session user", async () => {
    run.mockResolvedValue(ok(result))

    const res = await runNestingAction({ projectId: PROJECT_ID })

    expect(res).toEqual({ ok: true, job: result.job, sheets: result.sheets })
    // Mode defaults to FAST when the caller omits it (schema default).
    expect(run).toHaveBeenCalledWith("user_1", PROJECT_ID, "FAST")
    expect(revalidate).toHaveBeenCalledWith(`/dashboard/projects/${PROJECT_ID}`)
  })

  it("forwards an explicit ACCURATE mode to the service (FT-170)", async () => {
    run.mockResolvedValue(ok(result))

    await runNestingAction({ projectId: PROJECT_ID, mode: "ACCURATE" })

    expect(run).toHaveBeenCalledWith("user_1", PROJECT_ID, "ACCURATE")
  })

  it("an unexpected throw → errors.generic", async () => {
    run.mockRejectedValue(new Error("boom"))

    const res = await runNestingAction({ projectId: PROJECT_ID })

    expect(res).toEqual({ ok: false, error: { key: "errors.generic" } })
  })
})
