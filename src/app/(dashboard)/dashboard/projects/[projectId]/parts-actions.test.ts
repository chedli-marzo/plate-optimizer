import { revalidatePath } from "next/cache"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { ConfirmedPartView } from "@/modules/parts/services/parse.service"
import { requireUser } from "@/server/auth/session"
import type { ServerSession } from "@/server/auth/session"
import { err, ok } from "@/server/result"
import { parseService } from "@/server/di"

import {
  confirmPartAction,
  deleteConfirmedPartAction,
  parseAction,
  updateConfirmedPartAction,
} from "./parts-actions"

/**
 * Server Action tests for the parts dashboard (FT-040 · R5 · C3). App-glue: `requireUser` → validate →
 * `parseService` → map → `revalidatePath`. Session + service + `revalidatePath` mocked. Load-bearing:
 * a Zod failure returns a `validation.*` key (service not called); a service `PartError` returns its
 * `errors.*` key; success revalidates the project detail; `parseService` gets the session user id.
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))
vi.mock("@/server/di", () => ({
  parseService: {
    parse: vi.fn(),
    confirmPart: vi.fn(),
    updateConfirmedPart: vi.fn(),
    deleteConfirmedPart: vi.fn(),
  },
}))

const session = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const PROJECT_ID = "clh1234567890abcdefghijkl"
const FILE_ID = "clh0000000000abcdefghijkl"
const DP_ID = "clh1111111111abcdefghijkl"
const CP_ID = "clh2222222222abcdefghijkl"
const FIELDS = { quantity: 2, thickness: 3, material: "steel", rotation: 0 }

const confirmedView = { id: CP_ID } as unknown as ConfirmedPartView

const requireUserMock = vi.mocked(requireUser)
const parse = vi.mocked(parseService.parse)
const confirmPart = vi.mocked(parseService.confirmPart)
const updateConfirmedPart = vi.mocked(parseService.updateConfirmedPart)
const deleteConfirmedPart = vi.mocked(parseService.deleteConfirmedPart)
const revalidate = vi.mocked(revalidatePath)

beforeEach(() => {
  vi.clearAllMocks()
  requireUserMock.mockResolvedValue(session)
})

describe("parseAction", () => {
  it("validation failure → a validation.* key, service not called", async () => {
    const res = await parseAction({ projectId: PROJECT_ID, fileId: "nope" })
    expect(res).toEqual({ ok: false, error: "validation.idInvalid" })
    expect(parse).not.toHaveBeenCalled()
  })

  it("service PartError → its errors.* key", async () => {
    parse.mockResolvedValue(err({ code: "ALREADY_PARSING" }))
    const res = await parseAction({ projectId: PROJECT_ID, fileId: FILE_ID })
    expect(res).toEqual({ ok: false, error: "errors.alreadyParsing" })
  })

  it("success → { detected, warnings } + revalidates the project detail", async () => {
    parse.mockResolvedValue(ok({ detected: [], warnings: [] }))
    const res = await parseAction({ projectId: PROJECT_ID, fileId: FILE_ID })
    expect(res).toEqual({ ok: true, detected: [], warnings: [] })
    expect(parse).toHaveBeenCalledWith("user_1", FILE_ID)
    expect(revalidate).toHaveBeenCalledWith(`/dashboard/projects/${PROJECT_ID}`)
  })

  it("unexpected throw → errors.generic", async () => {
    parse.mockRejectedValue(new Error("boom"))
    const res = await parseAction({ projectId: PROJECT_ID, fileId: FILE_ID })
    expect(res).toEqual({ ok: false, error: "errors.generic" })
  })
})

describe("confirmPartAction", () => {
  it("bad id params → validation.idInvalid (service not called)", async () => {
    const res = await confirmPartAction({ projectId: "x", detectedPartId: DP_ID, ...FIELDS })
    expect(res).toEqual({ ok: false, error: "validation.idInvalid" })
    expect(confirmPart).not.toHaveBeenCalled()
  })

  it("bad fields → a validation.* key (service not called)", async () => {
    const res = await confirmPartAction({
      projectId: PROJECT_ID,
      detectedPartId: DP_ID,
      ...FIELDS,
      quantity: 0,
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe("validation.quantityMin")
    expect(confirmPart).not.toHaveBeenCalled()
  })

  it("service NOT_FOUND → errors.notFound", async () => {
    confirmPart.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await confirmPartAction({ projectId: PROJECT_ID, detectedPartId: DP_ID, ...FIELDS })
    expect(res).toEqual({ ok: false, error: "errors.notFound" })
  })

  it("success → { id } + revalidates; passes session id + validated fields", async () => {
    confirmPart.mockResolvedValue(ok(confirmedView))
    const res = await confirmPartAction({ projectId: PROJECT_ID, detectedPartId: DP_ID, ...FIELDS })
    expect(res).toEqual({ ok: true, id: CP_ID })
    expect(confirmPart).toHaveBeenCalledWith("user_1", PROJECT_ID, DP_ID, FIELDS)
    expect(revalidate).toHaveBeenCalledWith(`/dashboard/projects/${PROJECT_ID}`)
  })
})

describe("updateConfirmedPartAction", () => {
  it("bad fields → validation key", async () => {
    const res = await updateConfirmedPartAction({
      projectId: PROJECT_ID,
      id: CP_ID,
      ...FIELDS,
      thickness: -1,
    })
    expect(res.ok).toBe(false)
    expect(updateConfirmedPart).not.toHaveBeenCalled()
  })

  it("service NOT_FOUND → errors.notFound", async () => {
    updateConfirmedPart.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await updateConfirmedPartAction({ projectId: PROJECT_ID, id: CP_ID, ...FIELDS })
    expect(res).toEqual({ ok: false, error: "errors.notFound" })
  })

  it("success → ok + revalidates", async () => {
    updateConfirmedPart.mockResolvedValue(ok(undefined))
    const res = await updateConfirmedPartAction({ projectId: PROJECT_ID, id: CP_ID, ...FIELDS })
    expect(res).toEqual({ ok: true })
    expect(revalidate).toHaveBeenCalledWith(`/dashboard/projects/${PROJECT_ID}`)
  })
})

describe("deleteConfirmedPartAction", () => {
  it("service NOT_FOUND → errors.notFound", async () => {
    deleteConfirmedPart.mockResolvedValue(err({ code: "NOT_FOUND" }))
    const res = await deleteConfirmedPartAction({ projectId: PROJECT_ID, id: CP_ID })
    expect(res).toEqual({ ok: false, error: "errors.notFound" })
  })

  it("success → ok + revalidates", async () => {
    deleteConfirmedPart.mockResolvedValue(ok(undefined))
    const res = await deleteConfirmedPartAction({ projectId: PROJECT_ID, id: CP_ID })
    expect(res).toEqual({ ok: true })
    expect(revalidate).toHaveBeenCalledWith(`/dashboard/projects/${PROJECT_ID}`)
  })
})
