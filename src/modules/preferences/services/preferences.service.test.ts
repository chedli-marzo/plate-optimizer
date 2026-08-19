import { beforeEach, describe, expect, it, vi } from "vitest"

import { err, ok } from "@/server/result"

import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferencesValues,
} from "../constants/default-preferences"
import type { UserPreferencesView } from "../repositories/user-preferences.repository"
import { createPreferencesService } from "./preferences.service"

/**
 * Unit tests for the preferences service (FT-090) with a mocked `repo` — missing row → defaults (not
 * error), validation short-circuit, DbError → INTERNAL, and the no-ownership-port invariant (the owner
 * is always the session user). Mirrors `nesting-parameters.service.test.ts`.
 */

const USER_ID = "user1234567890abcdefghijkl"

const view: UserPreferencesView = {
  id: "pref234567890abcdefghijklm",
  userId: USER_ID,
  defaultKerf: 0.1,
  defaultMinSpacing: 3,
  defaultEdgeMargin: 8,
  units: "IN",
  createdAt: new Date("2026-07-12T00:00:00.000Z"),
  updatedAt: new Date("2026-07-12T00:00:00.000Z"),
}

const viewValues: UserPreferencesValues = {
  defaultKerf: 0.1,
  defaultMinSpacing: 3,
  defaultEdgeMargin: 8,
  units: "IN",
}

const validInput = { ...DEFAULT_USER_PREFERENCES }

const makeRepo = () => ({ findByUser: vi.fn(), upsert: vi.fn() })
let repo: ReturnType<typeof makeRepo>

beforeEach(() => {
  repo = makeRepo()
})

const service = () => createPreferencesService({ repo })

describe("get", () => {
  it("returns DEFAULT_USER_PREFERENCES when no row exists (not an error)", async () => {
    repo.findByUser.mockResolvedValue(ok(null))

    const res = await service().get(USER_ID)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(DEFAULT_USER_PREFERENCES)
  })

  it("projects the saved row down to values (no id/userId/timestamps)", async () => {
    repo.findByUser.mockResolvedValue(ok(view))

    const res = await service().get(USER_ID)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(viewValues)
  })

  it("maps a repo DbError to INTERNAL", async () => {
    repo.findByUser.mockResolvedValue(err({ code: "QUERY_FAILED" }))

    const res = await service().get(USER_ID)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })
})

describe("update", () => {
  it("returns INVALID_FIELDS and does not upsert when fields are malformed", async () => {
    const res = await service().update(USER_ID, { ...validInput, defaultKerf: -1 })

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INVALID_FIELDS")
    expect(repo.upsert).not.toHaveBeenCalled()
  })

  it("upserts validated values and returns them", async () => {
    repo.upsert.mockResolvedValue(ok(view))

    const res = await service().update(USER_ID, validInput)

    expect(repo.upsert).toHaveBeenCalledWith({ userId: USER_ID, data: DEFAULT_USER_PREFERENCES })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(viewValues)
  })

  it("maps a repo DbError to INTERNAL", async () => {
    repo.upsert.mockResolvedValue(err({ code: "QUERY_FAILED" }))

    const res = await service().update(USER_ID, validInput)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })

  it("takes the target user from the caller, never from client input (no ownership port needed)", async () => {
    repo.upsert.mockResolvedValue(ok(view))

    await service().update(USER_ID, { ...validInput, userId: "forged" })

    expect(repo.upsert).toHaveBeenCalledWith({ userId: USER_ID, data: DEFAULT_USER_PREFERENCES })
  })
})
