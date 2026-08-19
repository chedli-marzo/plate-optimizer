import { beforeEach, describe, expect, it, vi } from "vitest"

import { err, ok } from "@/server/result"

import {
  DEFAULT_NESTING_PARAMETERS,
  type NestingParametersValues,
} from "../constants/default-nesting-parameters"
import type { NestingParametersView } from "../repositories/nesting-parameters.repository"
import { createNestingParametersService } from "./nesting-parameters.service"

/**
 * Unit tests for the nesting-parameters service (FT-050 · R2 · C3) with mocked `repo` + `projects` —
 * ownership → NOT_FOUND, missing row → defaults (not error), validation short-circuit, DbError →
 * INTERNAL, and the no-status-change invariant (the port exposes no `advanceStatus`).
 */

const USER_ID = "user1234567890abcdefghijkl"
const PROJECT_ID = "proj1234567890abcdefghijkl"

const view: NestingParametersView = {
  id: "np1234567890abcdefghijklmn",
  projectId: PROJECT_ID,
  sheetWidth: 2000,
  sheetHeight: 1000,
  sheetThickness: 5,
  material: "Aluminium",
  pricingMode: "PER_SHEET",
  pricePerSheet: 30,
  pricePerKg: null,
  materialDensity: 2700,
  kerf: 0.1,
  minSpacing: 3,
  edgeMargin: 8,
  rotationMode: "FREE",
  createdAt: new Date("2026-07-10T00:00:00.000Z"),
  updatedAt: new Date("2026-07-10T00:00:00.000Z"),
}

const viewValues: NestingParametersValues = {
  sheetWidth: 2000,
  sheetHeight: 1000,
  sheetThickness: 5,
  material: "Aluminium",
  pricingMode: "PER_SHEET",
  pricePerSheet: 30,
  pricePerKg: null,
  materialDensity: 2700,
  kerf: 0.1,
  minSpacing: 3,
  edgeMargin: 8,
  rotationMode: "FREE",
}

const validInput = { ...DEFAULT_NESTING_PARAMETERS }

const makeRepo = () => ({ findByProject: vi.fn(), upsert: vi.fn() })
const makeProjects = () => ({ get: vi.fn().mockResolvedValue(ok({ id: PROJECT_ID })) })

let repo: ReturnType<typeof makeRepo>
let projects: ReturnType<typeof makeProjects>

beforeEach(() => {
  repo = makeRepo()
  projects = makeProjects()
})

const service = () => createNestingParametersService({ repo, projects })

describe("getForProject", () => {
  it("returns NOT_FOUND for a foreign/missing project (never touches the repo)", async () => {
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await service().getForProject(USER_ID, PROJECT_ID)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
    expect(repo.findByProject).not.toHaveBeenCalled()
  })

  it("returns DEFAULT_NESTING_PARAMETERS when no row exists (not NOT_FOUND)", async () => {
    repo.findByProject.mockResolvedValue(ok(null))

    const res = await service().getForProject(USER_ID, PROJECT_ID)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(DEFAULT_NESTING_PARAMETERS)
  })

  it("merges a FT-090 seed over the defaults when no row exists (prefill)", async () => {
    repo.findByProject.mockResolvedValue(ok(null))

    const res = await service().getForProject(USER_ID, PROJECT_ID, {
      kerf: 0.5,
      minSpacing: 12,
      edgeMargin: 20,
    })

    expect(res.ok).toBe(true)
    if (res.ok)
      expect(res.value).toEqual({
        ...DEFAULT_NESTING_PARAMETERS,
        kerf: 0.5,
        minSpacing: 12,
        edgeMargin: 20,
      })
  })

  it("ignores the seed when a saved row exists (never overwrites persisted values)", async () => {
    repo.findByProject.mockResolvedValue(ok(view))

    const res = await service().getForProject(USER_ID, PROJECT_ID, {
      kerf: 0.5,
      minSpacing: 12,
      edgeMargin: 20,
    })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(viewValues) // saved kerf 0.1 / spacing 3 / margin 8 win
  })

  it("projects the saved row down to values (no id/timestamps)", async () => {
    repo.findByProject.mockResolvedValue(ok(view))

    const res = await service().getForProject(USER_ID, PROJECT_ID)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(viewValues)
  })

  it("maps a repo DbError to INTERNAL", async () => {
    repo.findByProject.mockResolvedValue(err({ code: "QUERY_FAILED" }))

    const res = await service().getForProject(USER_ID, PROJECT_ID)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })
})

describe("saveForProject", () => {
  it("returns NOT_FOUND for a foreign project (never validates or writes)", async () => {
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await service().saveForProject(USER_ID, PROJECT_ID, validInput)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
    expect(repo.upsert).not.toHaveBeenCalled()
  })

  it("returns INVALID_FIELDS and does not upsert when fields are malformed", async () => {
    const res = await service().saveForProject(USER_ID, PROJECT_ID, {
      ...validInput,
      sheetWidth: -1,
    })

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INVALID_FIELDS")
    expect(repo.upsert).not.toHaveBeenCalled()
  })

  it("upserts validated values and returns them", async () => {
    repo.upsert.mockResolvedValue(ok(view))

    const res = await service().saveForProject(USER_ID, PROJECT_ID, validInput)

    expect(repo.upsert).toHaveBeenCalledWith({
      projectId: PROJECT_ID,
      data: DEFAULT_NESTING_PARAMETERS,
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(viewValues)
  })

  it("maps a repo DbError to INTERNAL", async () => {
    repo.upsert.mockResolvedValue(err({ code: "QUERY_FAILED" }))

    const res = await service().saveForProject(USER_ID, PROJECT_ID, validInput)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })

  it("never advances project status (the port exposes no advanceStatus)", () => {
    expect("advanceStatus" in projects).toBe(false)
  })
})
