import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Db, NestingJob } from "@/server/db"

import { DEFAULT_NESTING_PARAMETERS } from "../constants/default-nesting-parameters"
import type { RunSnapshot } from "../domain/run-snapshot"
import { bindNestingJobRepository, type NestingJobCreate } from "./nesting-job.repository"

/**
 * Unit tests for the nesting-job repository (FT-060 · R3 · C1) against a **mock `Db`** — assert the
 * project-scoped query shapes (unscoped `findUnique`, `(projectId, createdAt DESC)` list), the
 * `snapshot` Json↔RunSnapshot round-trip, and `DbError` mapping (never throws). Real-Postgres
 * integration (cascade, the index) is deferred (no harness — the FT-040/050 precedent).
 */

const PROJECT_ID = "proj1234567890abcdefghijkl"
const USER_ID = "user1234567890abcdefghijkl"
const JOB_ID = "job12345678901234567890abcd"

const snapshot: RunSnapshot = {
  version: 3,
  algorithmVersion: "fast-v2",
  strategy: "FAST",
  generatedAt: "2026-07-11T00:00:00.000Z",
  parameters: DEFAULT_NESTING_PARAMETERS,
  ordering: "bboxAreaDesc",
  format: null,
  candidates: [],
  parts: [
    {
      partId: "part1234567890abcdefghijkl",
      polygon: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
      boundingBox: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
      quantity: 2,
      rotation: 0,
      material: "Steel",
      thickness: 5,
    },
  ],
}

const fakeRow: NestingJob = {
  id: JOB_ID,
  projectId: PROJECT_ID,
  createdByUserId: USER_ID,
  mode: "FAST",
  status: "DONE",
  sheetStockId: null,
  chosenPricePerSheet: null,
  snapshot: snapshot as unknown as NestingJob["snapshot"],
  utilization: 0.25,
  wastePercent: 75,
  sheetsRequired: 1,
  estimatedWeight: 0.2355,
  stockWeight: 0.942,
  error: null,
  createdAt: new Date("2026-07-11T00:00:00.000Z"),
}

const createInput: NestingJobCreate = {
  projectId: PROJECT_ID,
  createdByUserId: USER_ID,
  mode: "FAST",
  status: "DONE",
  sheetStockId: null,
  chosenPricePerSheet: null,
  snapshot,
  utilization: 0.25,
  wastePercent: 75,
  sheetsRequired: 1,
  estimatedWeight: 0.2355,
  stockWeight: 0.942,
  error: null,
}

const delegate = {
  findUnique: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
}
const db = { nestingJob: delegate } as unknown as Db
const repo = bindNestingJobRepository(db)

beforeEach(() => {
  vi.clearAllMocks()
})

describe("findById", () => {
  it("reads by id (unscoped) and round-trips the snapshot Json→RunSnapshot", async () => {
    delegate.findUnique.mockResolvedValue(fakeRow)

    const res = await repo.findById({ id: JOB_ID })

    expect(delegate.findUnique).toHaveBeenCalledWith({ where: { id: JOB_ID } })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value?.id).toBe(JOB_ID)
      expect(res.value?.snapshot).toEqual(snapshot)
      expect(res.value?.status).toBe("DONE")
    }
  })

  it("returns null when no job exists (service maps to NOT_FOUND)", async () => {
    delegate.findUnique.mockResolvedValue(null)
    const res = await repo.findById({ id: JOB_ID })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBeNull()
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.findUnique.mockRejectedValue(new Error("boom"))
    const res = await repo.findById({ id: JOB_ID })
    expect(res.ok).toBe(false)
  })
})

describe("listByProject", () => {
  it("lists newest-first by (projectId, createdAt desc)", async () => {
    delegate.findMany.mockResolvedValue([fakeRow])

    const res = await repo.listByProject({ projectId: PROJECT_ID })

    expect(delegate.findMany).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID },
      orderBy: { createdAt: "desc" },
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toHaveLength(1)
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.findMany.mockRejectedValue(new Error("boom"))
    const res = await repo.listByProject({ projectId: PROJECT_ID })
    expect(res.ok).toBe(false)
  })
})

describe("listLatestDoneByUser", () => {
  it("queries the latest DONE job per project (distinct) scoped to the user, derives cost from current pricing, newest-first", async () => {
    const older = {
      id: "jobOld",
      projectId: "projA",
      createdAt: new Date("2026-07-01T00:00:00.000Z"),
      sheetsRequired: 2,
      utilization: 0.5,
      estimatedWeight: 1.1,
      stockWeight: 8,
      sheetStockId: null,
      chosenPricePerSheet: null,
      // per-sheet pricing → cost = 2 sheets × 10 = 20
      project: {
        name: "Alpha",
        nestingParameters: { pricingMode: "PER_SHEET", pricePerSheet: 10, pricePerKg: null },
      },
    }
    const newer = {
      id: "jobNew",
      projectId: "projB",
      createdAt: new Date("2026-07-15T00:00:00.000Z"),
      sheetsRequired: 1,
      utilization: 0.4,
      estimatedWeight: 2,
      stockWeight: 2,
      sheetStockId: null,
      chosenPricePerSheet: null,
      // per-kg pricing → cost = 2 kg stock × 5 = 10
      project: {
        name: "Bravo",
        nestingParameters: { pricingMode: "PER_KG", pricePerSheet: null, pricePerKg: 5 },
      },
    }
    // Return in a non-display order to prove the repo re-sorts by createdAt desc.
    delegate.findMany.mockResolvedValue([older, newer])

    const res = await repo.listLatestDoneByUser({ userId: USER_ID })

    expect(delegate.findMany).toHaveBeenCalledWith({
      where: { status: "DONE", project: { userId: USER_ID, deletedAt: null } },
      orderBy: [{ projectId: "asc" }, { createdAt: "desc" }],
      distinct: ["projectId"],
      select: {
        id: true,
        projectId: true,
        createdAt: true,
        sheetsRequired: true,
        utilization: true,
        estimatedWeight: true,
        stockWeight: true,
        sheetStockId: true,
        chosenPricePerSheet: true,
        project: {
          select: {
            name: true,
            nestingParameters: {
              select: { pricingMode: true, pricePerSheet: true, pricePerKg: true },
            },
          },
        },
      },
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.map((r) => r.jobId)).toEqual(["jobNew", "jobOld"]) // newest-first
      expect(res.value[0]).toMatchObject({ projectName: "Bravo", estimatedCost: 10 })
      expect(res.value[1]).toMatchObject({ projectName: "Alpha", estimatedCost: 20 })
    }
  })

  it("prices as the app default (not computed) when a project has no saved parameters", async () => {
    delegate.findMany.mockResolvedValue([
      {
        id: "jobX",
        projectId: "projX",
        createdAt: new Date("2026-07-10T00:00:00.000Z"),
        sheetsRequired: 3,
        utilization: 0.6,
        estimatedWeight: 1,
        stockWeight: 12,
        sheetStockId: null,
        chosenPricePerSheet: null,
        project: { name: "Xavier", nestingParameters: null },
      },
    ])

    const res = await repo.listLatestDoneByUser({ userId: USER_ID })

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value[0]?.estimatedCost).toBeNull() // default PER_SHEET, no rate
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.findMany.mockRejectedValue(new Error("boom"))
    const res = await repo.listLatestDoneByUser({ userId: USER_ID })
    expect(res.ok).toBe(false)
  })
})

describe("create", () => {
  it("inserts the job row (snapshot value→Json) and returns the view", async () => {
    delegate.create.mockResolvedValue(fakeRow)

    const res = await repo.create(createInput)

    expect(delegate.create).toHaveBeenCalledWith({
      data: {
        projectId: PROJECT_ID,
        createdByUserId: USER_ID,
        mode: "FAST",
        status: "DONE",
        sheetStockId: null,
        chosenPricePerSheet: null,
        snapshot,
        utilization: 0.25,
        wastePercent: 75,
        sheetsRequired: 1,
        estimatedWeight: 0.2355,
        stockWeight: 0.942,
        error: null,
      },
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.id).toBe(JOB_ID)
  })

  it("maps a thrown error to DbError (never throws)", async () => {
    delegate.create.mockRejectedValue(new Error("boom"))
    const res = await repo.create(createInput)
    expect(res.ok).toBe(false)
  })
})
