import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Db, NestingParameters } from "@/server/db"

import { DEFAULT_NESTING_PARAMETERS } from "../constants/default-nesting-parameters"
import { bindNestingParametersRepository } from "./nesting-parameters.repository"

/**
 * Unit tests for the nesting-parameters repository (FT-050 · R2 · C2) against a **mock `Db`** — assert
 * the project-scoped query shape (`findUnique`/`upsert` on the `@@unique(projectId)`), the
 * near-identity view mapping, and `DbError` mapping (never throws). Real-Postgres integration (the
 * unique-constraint upsert, cascade) is deferred to R5.
 */

const PROJECT_ID = "proj1234567890abcdefghijkl"
const ID = "np1234567890abcdefghijklmn"

const fakeRow: NestingParameters = {
  id: ID,
  projectId: PROJECT_ID,
  sheetWidth: 3000,
  sheetHeight: 1500,
  sheetThickness: 3,
  material: "Steel S235",
  pricingMode: "PER_SHEET",
  pricePerSheet: 42.5,
  pricePerKg: null,
  materialDensity: 7850,
  kerf: 0.2,
  minSpacing: 5,
  edgeMargin: 10,
  rotationMode: "STEP_90",
  createdAt: new Date("2026-07-10T00:00:00.000Z"),
  updatedAt: new Date("2026-07-10T00:00:00.000Z"),
}

const delegate = {
  findUnique: vi.fn(),
  upsert: vi.fn(),
}
const db = { nestingParameters: delegate } as unknown as Db
const repo = bindNestingParametersRepository(db)

beforeEach(() => {
  vi.clearAllMocks()
})

describe("findByProject", () => {
  it("queries by the unique projectId and maps the row to a view", async () => {
    delegate.findUnique.mockResolvedValue(fakeRow)

    const res = await repo.findByProject({ projectId: PROJECT_ID })

    expect(delegate.findUnique).toHaveBeenCalledWith({ where: { projectId: PROJECT_ID } })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value?.id).toBe(ID)
      expect(res.value?.material).toBe("Steel S235")
      expect(res.value?.rotationMode).toBe("STEP_90")
    }
  })

  it("returns null when no row exists (service maps to defaults, not NOT_FOUND)", async () => {
    delegate.findUnique.mockResolvedValue(null)

    const res = await repo.findByProject({ projectId: PROJECT_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBeNull()
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.findUnique.mockRejectedValue(new Error("boom"))
    const res = await repo.findByProject({ projectId: PROJECT_ID })
    expect(res.ok).toBe(false)
  })
})

describe("upsert", () => {
  it("upserts by projectId with create-vs-update payloads and returns the view", async () => {
    delegate.upsert.mockResolvedValue(fakeRow)

    const res = await repo.upsert({ projectId: PROJECT_ID, data: DEFAULT_NESTING_PARAMETERS })

    expect(delegate.upsert).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID },
      create: { projectId: PROJECT_ID, ...DEFAULT_NESTING_PARAMETERS },
      update: DEFAULT_NESTING_PARAMETERS,
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.projectId).toBe(PROJECT_ID)
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.upsert.mockRejectedValue(new Error("boom"))
    const res = await repo.upsert({ projectId: PROJECT_ID, data: DEFAULT_NESTING_PARAMETERS })
    expect(res.ok).toBe(false)
  })
})
