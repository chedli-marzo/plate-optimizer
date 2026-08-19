import { describe, expect, it } from "vitest"

import type { NestingJobView } from "./services/nesting.service"
import { toJobSummary } from "./nesting-job-summary"

/** `toJobSummary` (FT-060 · R5): projects the metrics fields and DROPS `snapshot` (no geometry client-side). */
describe("toJobSummary", () => {
  const job = {
    id: "job_1",
    projectId: "proj_1",
    createdByUserId: "user_1",
    mode: "FAST",
    status: "DONE",
    snapshot: { version: 1, parts: [{ partId: "p1", polygon: [], boundingBox: {} }] },
    utilization: 0.25,
    wastePercent: 75,
    sheetsRequired: 2,
    estimatedWeight: 1.5,
    estimatedCost: null,
    error: null,
    createdAt: new Date("2026-07-11T00:00:00.000Z"),
  } as unknown as NestingJobView

  it("maps the metrics fields", () => {
    const view = toJobSummary(job)
    expect(view).toEqual({
      id: "job_1",
      status: "DONE",
      utilization: 0.25,
      wastePercent: 75,
      sheetsRequired: 2,
      estimatedWeight: 1.5,
      estimatedCost: null,
      error: null,
      createdAt: job.createdAt,
    })
  })

  it("drops the snapshot (geometry) and createdByUserId", () => {
    const view = toJobSummary(job)
    expect("snapshot" in view).toBe(false)
    expect("createdByUserId" in view).toBe(false)
  })
})
