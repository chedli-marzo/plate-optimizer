import { beforeEach, describe, expect, it, vi } from "vitest"

import type { Db } from "@/server/db"
import { err, ok } from "@/server/result"

import { DEFAULT_NESTING_PARAMETERS } from "../constants/default-nesting-parameters"
import type { NestingParametersValues } from "../constants/default-nesting-parameters"
import type { NestingJobView } from "../repositories/nesting-job.repository"
import { polygonNestingStrategy } from "../strategy/polygon-nesting-strategy"
import { rectanglePackingStrategy } from "../strategy/rectangle-packing-strategy"
import { createNestingService, type ConfirmedPartRow, type StockFormatRow } from "./nesting.service"

/**
 * Unit tests for `NestingService` (FT-060 · R3 · C2) with **hand-built fakes** (no `@/server/di`) and
 * the real pure strategy + metrics (R2) — so a run exercises the whole assemble → pack → measure →
 * persist path. `now` is injected for determinism. Real-Postgres integration is deferred (no harness).
 */

const USER = "user1234567890abcdefghijkl"
const PROJECT = "proj1234567890abcdefghijkl"
const JOB = "job12345678901234567890abcd"
const NOW = new Date("2026-07-11T00:00:00.000Z")

const box = (w: number, h: number) => ({ minX: 0, minY: 0, maxX: w, maxY: h })
const squarePoly = (w: number, h: number) => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
]

const partRow = (
  id: string,
  w: number,
  h: number,
  quantity = 1,
  stock: { material?: string; thickness?: number } = {},
): ConfirmedPartRow => ({
  id,
  polygon: squarePoly(w, h),
  boundingBox: box(w, h),
  quantity,
  rotation: 0,
  material: stock.material ?? "Steel",
  thickness: stock.thickness ?? 5,
})

const jobView = (over: Partial<NestingJobView> = {}): NestingJobView => ({
  id: JOB,
  projectId: PROJECT,
  createdByUserId: USER,
  mode: "FAST",
  status: "DONE",
  sheetStockId: null,
  chosenPricePerSheet: null,
  snapshot: {
    version: 3,
    algorithmVersion: "fast-v2",
    strategy: "FAST",
    generatedAt: NOW.toISOString(),
    parameters: DEFAULT_NESTING_PARAMETERS,
    ordering: "bboxAreaDesc",
    format: null,
    candidates: [],
    parts: [],
  },
  utilization: 0.5,
  wastePercent: 50,
  sheetsRequired: 1,
  estimatedWeight: 1,
  stockWeight: 4,
  error: null,
  createdAt: NOW,
  ...over,
})

const sheetView = () => ({
  id: "sht12345678901234567890abcd",
  nestingJobId: JOB,
  index: 0,
  placements: [{ partId: "p1", x: 10, y: 10, rotation: 0 }],
  utilization: 0.5,
})

const build = (
  over: {
    status?: NestingJobView["status"] | "PARTS_READY" | "NESTED"
    parts?: readonly ConfirmedPartRow[]
    parameters?: NestingParametersValues
    maxParts?: number
    stock?: readonly StockFormatRow[]
    stockError?: boolean
    accurateEntitled?: boolean
  } & Record<string, unknown> = {},
) => {
  const txJobs = {
    findById: vi.fn(),
    listByProject: vi.fn(),
    listLatestDoneByUser: vi.fn().mockResolvedValue(ok([])),
    create: vi.fn(),
    countByUserSince: vi.fn().mockResolvedValue(ok(0)),
  }
  const txSheets = { createMany: vi.fn(), listByJob: vi.fn() }
  const jobs = {
    findById: vi.fn(),
    listByProject: vi.fn(),
    listLatestDoneByUser: vi.fn().mockResolvedValue(ok([])),
    create: vi.fn(), // base repo — the FAILED (PART_TOO_LARGE) path
    countByUserSince: vi.fn().mockResolvedValue(ok(0)),
  }
  const sheets = { createMany: vi.fn(), listByJob: vi.fn() }

  // Sensible happy-path defaults.
  txJobs.create.mockResolvedValue(ok(jobView()))
  txSheets.createMany.mockResolvedValue(ok(1))
  sheets.listByJob.mockResolvedValue(ok([sheetView()]))

  const projectStatus = (over.status as "PARTS_READY" | "NESTED") ?? "PARTS_READY"
  const projects = {
    get: vi.fn().mockResolvedValue(ok({ status: projectStatus })),
    advanceStatus: vi.fn().mockResolvedValue(ok(undefined)),
  }
  const parts = {
    listByProject: vi.fn().mockResolvedValue(ok(over.parts ?? [partRow("p1", 100, 100)])),
  }
  const parameters = {
    getForProject: vi.fn().mockResolvedValue(ok(over.parameters ?? DEFAULT_NESTING_PARAMETERS)),
  }

  const withTransaction = <T>(fn: (tx: Db) => Promise<T>): Promise<T> => fn({} as Db)

  // FT-160 — a stock port is wired only when the test provides formats (or forces an error); otherwise
  // absent, so the run uses the project-params fallback (the pre-FT-160 behaviour every other test relies on).
  const stock =
    over.stockError || over.stock
      ? {
          listActive: vi
            .fn()
            .mockResolvedValue(over.stockError ? err({ code: "DB" }) : ok(over.stock ?? [])),
        }
      : undefined

  const service = createNestingService({
    jobs,
    bindJobs: vi.fn(() => txJobs),
    sheets,
    bindSheets: vi.fn(() => txSheets),
    parts,
    parameters,
    projects,
    modes: {
      FAST: {
        strategy: rectanglePackingStrategy,
        algorithmVersion: "fast-v2",
        maxParts: over.maxParts ?? 5000,
      },
      ACCURATE: {
        strategy: polygonNestingStrategy,
        algorithmVersion: "accurate-v1",
        maxParts: over.maxParts ?? 5000,
      },
    },
    now: () => NOW,
    withTransaction,
    stock,
    // FT-170 — inject an entitlement port only when the test opts in; absence ⇒ ACCURATE ungated.
    usageLimits:
      over.accurateEntitled === undefined
        ? undefined
        : {
            checkRunQuota: vi.fn().mockResolvedValue(ok(undefined)),
            canUseAccurateNesting: vi.fn().mockResolvedValue(over.accurateEntitled),
          },
  })

  return { service, jobs, txJobs, sheets, txSheets, projects, parts, parameters, withTransaction }
}

beforeEach(() => vi.clearAllMocks())

describe("run — guards", () => {
  it("returns NOT_FOUND for a foreign/missing project", async () => {
    const { service, projects } = build()
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("returns NOT_READY when the project has zero confirmed parts", async () => {
    const { service, txJobs } = build({ parts: [] })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_READY")
    expect(txJobs.create).not.toHaveBeenCalled()
  })

  it("returns TOO_COMPLEX when expanded placements exceed the cap (no job written)", async () => {
    const { service, jobs, txJobs } = build({ parts: [partRow("p1", 10, 10, 10)], maxParts: 5 })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("TOO_COMPLEX")
    expect(jobs.create).not.toHaveBeenCalled()
    expect(txJobs.create).not.toHaveBeenCalled()
  })
})

describe("run — FT-130 material/thickness consistency", () => {
  it("rejects mixed material with MIXED_MATERIAL_THICKNESS (no job written)", async () => {
    const { service, jobs, txJobs } = build({
      parts: [
        partRow("p1", 100, 100, 1, { material: "Steel", thickness: 5 }),
        partRow("p2", 100, 100, 1, { material: "Aluminium", thickness: 5 }),
      ],
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("MIXED_MATERIAL_THICKNESS")
    expect(jobs.create).not.toHaveBeenCalled()
    expect(txJobs.create).not.toHaveBeenCalled()
  })

  it("rejects mixed thickness of the same material (thickness-only conflict)", async () => {
    const { service, txJobs } = build({
      parts: [
        partRow("p1", 100, 100, 1, { material: "Steel", thickness: 3 }),
        partRow("p2", 100, 100, 1, { material: "Steel", thickness: 6 }),
      ],
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("MIXED_MATERIAL_THICKNESS")
    expect(txJobs.create).not.toHaveBeenCalled()
  })

  it("attaches the distinct groups sorted material ASC → thickness ASC", async () => {
    const { service } = build({
      parts: [
        partRow("p1", 100, 100, 1, { material: "Steel", thickness: 6 }),
        partRow("p2", 100, 100, 1, { material: "Aluminium", thickness: 5 }),
        partRow("p3", 100, 100, 1, { material: "Steel", thickness: 3 }),
        partRow("p4", 100, 100, 1, { material: "Steel", thickness: 6 }), // duplicate group
      ],
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.stockGroups).toEqual([
        { material: "Aluminium", thickness: 5 },
        { material: "Steel", thickness: 3 },
        { material: "Steel", thickness: 6 },
      ])
    }
  })

  it("nests a single-group project and snapshots each part's material + thickness", async () => {
    const { service, txJobs } = build({
      parts: [partRow("p1", 100, 100, 1, { material: "Steel", thickness: 8 })],
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    const createArgs = txJobs.create.mock.calls[0]![0]
    expect(createArgs.snapshot.parts[0]).toMatchObject({ material: "Steel", thickness: 8 })
  })

  it("weighs by the PART thickness, not parameters.sheetThickness (weight scales with part t)", async () => {
    // Same everything but part thickness 5 vs 10; the sheet parameter is fixed → weight must double.
    const thin = build({ parts: [partRow("p1", 100, 100, 1, { thickness: 5 })] })
    const thick = build({ parts: [partRow("p1", 100, 100, 1, { thickness: 10 })] })

    await thin.service.run(USER, PROJECT)
    await thick.service.run(USER, PROJECT)

    const wThin = thin.txJobs.create.mock.calls[0]![0].estimatedWeight as number
    const wThick = thick.txJobs.create.mock.calls[0]![0].estimatedWeight as number
    expect(wThin).toBeGreaterThan(0)
    expect(wThick).toBeCloseTo(2 * wThin, 10)
  })
})

const fmt = (id: string, over: Partial<StockFormatRow> = {}): StockFormatRow => ({
  id,
  label: id,
  width: 1000,
  height: 1000,
  thickness: 5, // matches partRow's default thickness
  material: "Steel", // matches partRow's default material
  pricePerSheet: 10,
  ...over,
})

describe("run — FT-160 multi-format selection", () => {
  it("nests every matching format and keeps the cheapest", async () => {
    const { service, txJobs } = build({
      parts: [partRow("p1", 100, 100)],
      stock: [
        fmt("A", { width: 500, height: 500, pricePerSheet: 10 }),
        fmt("B", { width: 1000, height: 1000, pricePerSheet: 8 }),
      ],
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    const args = txJobs.create.mock.calls[0]![0]
    expect(args.sheetStockId).toBe("B") // €8 < €10, both hold the single part on 1 sheet
    expect(args.chosenPricePerSheet).toBe(8)
    expect(args.snapshot.format.sheetStockId).toBe("B")
    expect(args.snapshot.candidates).toHaveLength(2)
    expect(args.snapshot.parameters.sheetWidth).toBe(1000) // winner's dims drive the drawn sheet
  })

  it("skips a format a part cannot fit, keeping the one that fits", async () => {
    const { service, txJobs } = build({
      parts: [partRow("big", 600, 600)],
      stock: [
        fmt("small", { width: 500, height: 500, pricePerSheet: 5 }),
        fmt("large", { width: 2000, height: 2000, pricePerSheet: 9 }),
      ],
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    const args = txJobs.create.mock.calls[0]![0]
    expect(args.sheetStockId).toBe("large")
    expect(args.snapshot.candidates).toHaveLength(1) // only the fitting format is a candidate
  })

  it("returns PART_TOO_LARGE when no matching format can hold every part", async () => {
    const { service, jobs } = build({
      parts: [partRow("huge", 600, 600)],
      stock: [fmt("small", { width: 500, height: 500 })],
    })
    jobs.create.mockResolvedValue(ok(jobView({ status: "FAILED", error: "PART_TOO_LARGE" })))

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("PART_TOO_LARGE")
    expect(jobs.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: "FAILED", sheetStockId: null, error: "PART_TOO_LARGE" }),
    )
  })

  it("falls back to project params when no active format matches the material/thickness", async () => {
    const { service, txJobs } = build({
      parts: [partRow("p1", 100, 100)], // Steel / 5
      stock: [fmt("alu", { material: "Aluminium" })], // wrong material → no match
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    const args = txJobs.create.mock.calls[0]![0]
    expect(args.sheetStockId).toBeNull() // project-params fallback
    expect(args.chosenPricePerSheet).toBeNull()
    expect(args.snapshot.format.sheetStockId).toBeNull()
    expect(args.snapshot.candidates).toHaveLength(1)
  })

  it("maps a stock read fault to INTERNAL (no job written)", async () => {
    const { service, jobs, txJobs } = build({ stockError: true })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
    expect(jobs.create).not.toHaveBeenCalled()
    expect(txJobs.create).not.toHaveBeenCalled()
  })
})

describe("run — PART_TOO_LARGE", () => {
  it("persists a FAILED job (audit) and returns PART_TOO_LARGE", async () => {
    const { service, jobs } = build({ parts: [partRow("big", 5000, 5000)] })
    jobs.create.mockResolvedValue(ok(jobView({ status: "FAILED", error: "PART_TOO_LARGE" })))

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("PART_TOO_LARGE")
    expect(jobs.create).toHaveBeenCalledTimes(1)
    expect(jobs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "FAILED",
        error: "PART_TOO_LARGE",
        utilization: null,
        sheetsRequired: null,
      }),
    )
  })

  it("is rotation-aware: a tall part that fits rotated (STEP_90) is NOT too large", async () => {
    // 100 × 2000 on usable 2980 × 1480: as-is h=2000 > 1480, but swapped fits (w=2000, h=100).
    const { service, jobs, txJobs } = build({ parts: [partRow("tall", 100, 2000)] })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    expect(jobs.create).not.toHaveBeenCalled() // no FAILED job
    expect(txJobs.create).toHaveBeenCalledTimes(1) // a DONE job instead
  })

  it("rejects the same tall part when rotationMode is NONE", async () => {
    const { service, jobs } = build({
      parts: [partRow("tall", 100, 2000)],
      parameters: { ...DEFAULT_NESTING_PARAMETERS, rotationMode: "NONE" },
    })
    jobs.create.mockResolvedValue(ok(jobView({ status: "FAILED", error: "PART_TOO_LARGE" })))

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("PART_TOO_LARGE")
  })
})

describe("run — happy path", () => {
  it("persists a DONE job + sheets, snapshots geometry once, advances status, returns the aggregate", async () => {
    const { service, txJobs, txSheets, projects } = build({
      parts: [partRow("p1", 100, 100), partRow("p2", 100, 100, 3)],
    })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.job.id).toBe(JOB)
      expect(res.value.sheets).toHaveLength(1)
    }

    const createArgs = txJobs.create.mock.calls[0]![0]
    expect(createArgs.status).toBe("DONE")
    expect(createArgs.createdByUserId).toBe(USER)
    expect(createArgs.error).toBeNull()
    expect(createArgs.sheetsRequired).toBe(1)
    // Geometry stored ONCE per distinct part (2), NOT per expanded placement (4).
    expect(createArgs.snapshot.parts).toHaveLength(2)
    expect(createArgs.snapshot.generatedAt).toBe(NOW.toISOString())
    expect(txSheets.createMany).toHaveBeenCalledTimes(1)
    expect(projects.advanceStatus).toHaveBeenCalledWith(USER, PROJECT, "NESTED")
  })

  it("does not advance (or error) when the project is already NESTED (re-nest)", async () => {
    const { service, projects, txJobs } = build({ status: "NESTED" })

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    expect(txJobs.create).toHaveBeenCalledTimes(1)
    expect(projects.advanceStatus).not.toHaveBeenCalled()
  })

  it("still succeeds when the post-commit status advance fails (non-fatal)", async () => {
    const { service, projects } = build()
    projects.advanceStatus.mockResolvedValue(err({ code: "INTERNAL" }))

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true) // the job is the committed product
  })

  it("is deterministic — same inputs yield identical metrics regardless of the clock", async () => {
    const a = build()
    const b = build()
    await a.service.run(USER, PROJECT)
    await b.service.run(USER, PROJECT)

    const ca = a.txJobs.create.mock.calls[0]![0]
    const cb = b.txJobs.create.mock.calls[0]![0]
    expect(ca.utilization).toBe(cb.utilization)
    expect(ca.sheetsRequired).toBe(cb.sheetsRequired)
  })
})

describe("run — FT-170 mode selection", () => {
  it("defaults to FAST — persists mode FAST + a fast-v2 snapshot", async () => {
    const { service, txJobs } = build()

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(true)
    const args = txJobs.create.mock.calls[0]![0]
    expect(args.mode).toBe("FAST")
    expect(args.snapshot.strategy).toBe("FAST")
    expect(args.snapshot.algorithmVersion).toBe("fast-v2")
  })

  it("runs the ACCURATE true-shape packer when mode is ACCURATE — persists mode + accurate-v1 snapshot", async () => {
    const { service, txJobs } = build()

    const res = await service.run(USER, PROJECT, "ACCURATE")

    expect(res.ok).toBe(true)
    const args = txJobs.create.mock.calls[0]![0]
    expect(args.mode).toBe("ACCURATE")
    expect(args.snapshot.strategy).toBe("ACCURATE")
    expect(args.snapshot.algorithmVersion).toBe("accurate-v1")
    expect(args.sheetsRequired).toBeGreaterThanOrEqual(1)
  })

  it("applies the requested mode's own work cap (TOO_COMPLEX)", async () => {
    // Cap = 2; three placements exceed it before any packing, regardless of mode.
    const { service, txJobs } = build({ parts: [partRow("p1", 50, 50, 3)], maxParts: 2 })

    const res = await service.run(USER, PROJECT, "ACCURATE")

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("TOO_COMPLEX")
    expect(txJobs.create).not.toHaveBeenCalled()
  })

  it("rejects ACCURATE without the Pro entitlement (ACCURATE_REQUIRES_PRO, no job)", async () => {
    const { service, txJobs } = build({ accurateEntitled: false })

    const res = await service.run(USER, PROJECT, "ACCURATE")

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("ACCURATE_REQUIRES_PRO")
    expect(txJobs.create).not.toHaveBeenCalled()
  })

  it("allows ACCURATE for an entitled (Pro) user", async () => {
    const { service, txJobs } = build({ accurateEntitled: true })

    const res = await service.run(USER, PROJECT, "ACCURATE")

    expect(res.ok).toBe(true)
    expect(txJobs.create.mock.calls[0]![0].mode).toBe("ACCURATE")
  })

  it("never gates FAST on the entitlement", async () => {
    const { service, txJobs } = build({ accurateEntitled: false })

    const res = await service.run(USER, PROJECT, "FAST")

    expect(res.ok).toBe(true)
    expect(txJobs.create.mock.calls[0]![0].mode).toBe("FAST")
  })
})

describe("run — atomic persist", () => {
  it("rolls back and returns INTERNAL when the job insert fails", async () => {
    const { service, txJobs, txSheets } = build()
    txJobs.create.mockResolvedValue(err({ code: "UNKNOWN", cause: new Error("db") }))

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
    expect(txSheets.createMany).not.toHaveBeenCalled()
  })

  it("rolls back and returns INTERNAL when the sheet insert fails", async () => {
    const { service, txSheets } = build()
    txSheets.createMany.mockResolvedValue(err({ code: "UNKNOWN", cause: new Error("db") }))

    const res = await service.run(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })
})

describe("getJob", () => {
  it("composes { job, sheets } for an owned job", async () => {
    const { service, jobs, sheets } = build()
    jobs.findById.mockResolvedValue(ok(jobView()))

    const res = await service.getJob(USER, JOB)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.sheets).toHaveLength(1)
    expect(sheets.listByJob).toHaveBeenCalledWith({ nestingJobId: JOB })
  })

  it("returns NOT_FOUND for a missing job", async () => {
    const { service, jobs } = build()
    jobs.findById.mockResolvedValue(ok(null))

    const res = await service.getJob(USER, JOB)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("returns NOT_FOUND for a foreign job (owner-check fails, non-enumerating)", async () => {
    const { service, jobs, projects } = build()
    jobs.findById.mockResolvedValue(ok(jobView()))
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await service.getJob(USER, JOB)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })
})

describe("listJobs", () => {
  it("returns the owned project's jobs newest-first", async () => {
    const { service, jobs } = build()
    jobs.listByProject.mockResolvedValue(ok([jobView()]))

    const res = await service.listJobs(USER, PROJECT)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toHaveLength(1)
    expect(jobs.listByProject).toHaveBeenCalledWith({ projectId: PROJECT })
  })

  it("returns NOT_FOUND for a foreign project", async () => {
    const { service, projects } = build()
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await service.listJobs(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })
})

describe("getLatestJob", () => {
  it("composes { job, sheets } for the newest owned job", async () => {
    const { service, jobs } = build()
    jobs.listByProject.mockResolvedValue(ok([jobView(), jobView({ id: "older" })]))

    const res = await service.getLatestJob(USER, PROJECT)

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value?.job.id).toBe(JOB) // head = newest (repo contract)
      expect(res.value?.sheets).toHaveLength(1)
    }
    expect(jobs.listByProject).toHaveBeenCalledWith({ projectId: PROJECT })
  })

  it("returns null when the project has never nested (not an error)", async () => {
    const { service, jobs } = build()
    jobs.listByProject.mockResolvedValue(ok([]))

    const res = await service.getLatestJob(USER, PROJECT)

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toBeNull()
  })

  it("returns NOT_FOUND for a foreign project", async () => {
    const { service, projects } = build()
    projects.get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    const res = await service.getLatestJob(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("returns INTERNAL when the job list read faults", async () => {
    const { service, jobs } = build()
    jobs.listByProject.mockResolvedValue(err({ code: "DB", cause: new Error("boom") }))

    const res = await service.getLatestJob(USER, PROJECT)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })
})

describe("listCompletedForUser", () => {
  it("passes through the repo's completed-nesting summaries (no per-project owner check)", async () => {
    const { service, jobs, projects } = build()
    const summary = {
      jobId: "job1",
      projectId: "projA",
      projectName: "Alpha",
      createdAt: NOW,
      sheetsRequired: 2,
      utilization: 0.5,
      estimatedWeight: 1.1,
      estimatedCost: 20,
    }
    jobs.listLatestDoneByUser.mockResolvedValue(ok([summary]))

    const res = await service.listCompletedForUser(USER)

    expect(jobs.listLatestDoneByUser).toHaveBeenCalledWith({ userId: USER })
    expect(projects.get).not.toHaveBeenCalled() // ownership is in the query
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual([summary])
  })

  it("returns INTERNAL when the read faults", async () => {
    const { service, jobs } = build()
    jobs.listLatestDoneByUser.mockResolvedValue(err({ code: "DB", cause: new Error("boom") }))

    const res = await service.listCompletedForUser(USER)

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })
})
