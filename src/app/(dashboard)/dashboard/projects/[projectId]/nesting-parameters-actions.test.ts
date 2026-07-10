import { revalidatePath } from "next/cache"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { DEFAULT_NESTING_PARAMETERS } from "@/modules/nesting"
import { requireUser } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { err, ok } from "@/server/result"
import { nestingParametersService } from "@/server/di"

import { saveNestingParametersAction } from "./nesting-parameters-actions"

/**
 * Server Action tests for the nesting-parameters dashboard (FT-050 · R3 · C2). App-glue: `requireUser`
 * → validate → `nestingParametersService.saveForProject` → map → `revalidatePath`. Session + service +
 * `revalidatePath` mocked. Load-bearing: a Zod failure returns a `validation.*` key (service not
 * called); a service `NestingParamsError` returns its `errors.*` key; success revalidates the project
 * detail; the service gets the session user id.
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))
vi.mock("@/server/di", () => ({
  nestingParametersService: { saveForProject: vi.fn() },
}))

const session = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const PROJECT_ID = "clh1234567890abcdefghijkl"
const validInput = { projectId: PROJECT_ID, ...DEFAULT_NESTING_PARAMETERS }

const requireUserMock = vi.mocked(requireUser)
const saveForProject = vi.mocked(nestingParametersService.saveForProject)
const revalidate = vi.mocked(revalidatePath)

beforeEach(() => {
  vi.clearAllMocks()
  requireUserMock.mockResolvedValue(session)
})

describe("saveNestingParametersAction", () => {
  it("returns a validation key for a bad projectId (service not called)", async () => {
    const res = await saveNestingParametersAction({ ...validInput, projectId: "nope" })

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe("validation.idInvalid")
    expect(saveForProject).not.toHaveBeenCalled()
  })

  it("returns a validation key for malformed fields (service not called)", async () => {
    const res = await saveNestingParametersAction({ ...validInput, sheetWidth: -1 })

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe("validation.sheetWidthPositive")
    expect(saveForProject).not.toHaveBeenCalled()
  })

  it("maps a service NOT_FOUND to its errors key", async () => {
    saveForProject.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await saveNestingParametersAction(validInput)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe("errors.notFound")
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("saves, revalidates the project detail, and returns the parameters", async () => {
    saveForProject.mockResolvedValue(ok(DEFAULT_NESTING_PARAMETERS))

    const res = await saveNestingParametersAction(validInput)

    expect(saveForProject).toHaveBeenCalledWith("user_1", PROJECT_ID, DEFAULT_NESTING_PARAMETERS)
    expect(revalidate).toHaveBeenCalledWith(`/dashboard/projects/${PROJECT_ID}`)
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.parameters).toEqual(DEFAULT_NESTING_PARAMETERS)
  })

  it("returns errors.generic when the service throws", async () => {
    saveForProject.mockRejectedValue(new Error("boom"))

    const res = await saveNestingParametersAction(validInput)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe("errors.generic")
  })
})
