import { beforeEach, describe, expect, it, vi } from "vitest"

import { err, ok } from "@/server/result"

import {
  createReportService,
  type NestingJobPort,
  type ProjectAccessPort,
  type ReportPricingPort,
} from "./report.service"
import type { ReportLabels } from "./report-labels"
import type { ReportSource } from "./report-model"

const LABELS = {} as unknown as ReportLabels // the fake renderer ignores labels

const source = (status = "DONE"): ReportSource => ({
  job: {
    status,
    projectId: "proj1",
    createdAt: new Date("2026-07-12T00:00:00.000Z"),
    utilization: 0.4,
    wastePercent: 60,
    sheetsRequired: 1,
    estimatedWeight: 2,
    stockWeight: 8,
    snapshot: {
      strategy: "FAST",
      algorithmVersion: "fast-v1",
      parameters: {
        sheetWidth: 1000,
        sheetHeight: 500,
        sheetThickness: 3,
        material: null,
        materialDensity: 7850,
        edgeMargin: 10,
      },
      parts: [],
    },
  },
  sheets: [],
})

// Current pricing port — the service reads it to derive cost (not from the immutable job).
const pricingPort = (): ReportPricingPort => ({
  getForProject: vi
    .fn()
    .mockResolvedValue(ok({ pricingMode: "PER_SHEET", pricePerSheet: null, pricePerKg: null })),
})

const build = (over: { status?: string; projectStatus?: string } = {}) => {
  const jobs: NestingJobPort = { getJob: vi.fn().mockResolvedValue(ok(source(over.status))) }
  const projects: ProjectAccessPort = {
    get: vi
      .fn()
      .mockResolvedValue(ok({ name: "Bracket Batch #1", status: over.projectStatus ?? "NESTED" })),
    advanceStatus: vi.fn().mockResolvedValue(ok(undefined)),
  }
  const parameters = pricingPort()
  const render = vi.fn().mockResolvedValue(Buffer.from("%PDF-1.7 fake"))
  const service = createReportService({ jobs, projects, parameters, render })
  return { service, jobs, projects, parameters, render }
}

const USER = "user_1"
const JOB = "clh1234567890abcdefghijkl"

beforeEach(() => vi.clearAllMocks())

describe("ReportService.generate", () => {
  it("returns a PDF buffer + slugified filename for an owned DONE job", async () => {
    const { service, render } = build()
    const res = await service.generate(USER, JOB, LABELS)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.body.subarray(0, 5).toString()).toBe("%PDF-")
      expect(res.value.filename).toBe("report-bracket-batch-1-clh12345.pdf")
    }
    expect(render).toHaveBeenCalledTimes(1)
  })

  it("returns NOT_FOUND for a foreign/missing job (never renders)", async () => {
    const jobs: NestingJobPort = { getJob: vi.fn().mockResolvedValue(err({ code: "NOT_FOUND" })) }
    const projects: ProjectAccessPort = { get: vi.fn(), advanceStatus: vi.fn() }
    const parameters = pricingPort()
    const render = vi.fn()
    const res = await createReportService({ jobs, projects, parameters, render }).generate(
      USER,
      JOB,
      LABELS,
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
    expect(render).not.toHaveBeenCalled()
    expect(projects.get).not.toHaveBeenCalled()
  })

  it("returns NOT_READY for a non-DONE job (never renders)", async () => {
    const { service, render } = build({ status: "FAILED" })
    const res = await service.generate(USER, JOB, LABELS)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_READY")
    expect(render).not.toHaveBeenCalled()
  })

  it("maps a render throw to INTERNAL", async () => {
    const jobs: NestingJobPort = { getJob: vi.fn().mockResolvedValue(ok(source())) }
    const projects: ProjectAccessPort = {
      get: vi.fn().mockResolvedValue(ok({ name: "P", status: "NESTED" })),
      advanceStatus: vi.fn().mockResolvedValue(ok(undefined)),
    }
    const parameters = pricingPort()
    const render = vi.fn().mockRejectedValue(new Error("boom"))
    const res = await createReportService({ jobs, projects, parameters, render }).generate(
      USER,
      JOB,
      LABELS,
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INTERNAL")
  })

  it("advances NESTED → REPORT_READY once the PDF is rendered", async () => {
    const { service, projects } = build()
    await service.generate(USER, JOB, LABELS)
    expect(projects.get).toHaveBeenCalledWith(USER, "proj1")
    expect(projects.advanceStatus).toHaveBeenCalledWith(USER, "proj1", "REPORT_READY")
  })

  it("does not re-advance a project already at REPORT_READY (re-download)", async () => {
    const { service, projects } = build({ projectStatus: "REPORT_READY" })
    const res = await service.generate(USER, JOB, LABELS)
    expect(res.ok).toBe(true)
    expect(projects.advanceStatus).not.toHaveBeenCalled()
  })

  it("still returns the PDF when the status advance fails (non-fatal)", async () => {
    const { service, projects } = build()
    vi.mocked(projects.advanceStatus).mockResolvedValue(err({ code: "CONFLICT" }))
    const res = await service.generate(USER, JOB, LABELS)
    expect(res.ok).toBe(true)
  })
})
