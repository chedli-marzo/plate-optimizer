import { describe, expect, it } from "vitest"

import { boundsOf } from "@/shared/utils/geometry"
import type { Polygon } from "@/shared/utils/geometry"

import { DEFAULT_NESTING_PARAMETERS } from "../constants/default-nesting-parameters"
import type { NestingParametersValues } from "../constants/default-nesting-parameters"
import type { Placement } from "../domain/nesting-plan"
import type { RunSnapshot, SnapshotPart } from "../domain/run-snapshot"
import type { NestingResult } from "../services/nesting.service"
import type { NestingJobView } from "../repositories/nesting-job.repository"
import type { SheetView } from "../repositories/sheet.repository"
import { toSheetLayout } from "./sheet-layout"

const rect = (w: number, h: number): Polygon => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
]

const snapshotPart = (partId: string, polygon: Polygon): SnapshotPart => ({
  partId,
  polygon,
  boundingBox: boundsOf(polygon),
  quantity: 1,
  rotation: 0,
})

const makeJob = (
  parts: readonly SnapshotPart[],
  sheets: readonly Pick<SheetView, "index" | "placements" | "utilization">[],
  parameters: NestingParametersValues = DEFAULT_NESTING_PARAMETERS,
): NestingResult => {
  const snapshot: RunSnapshot = {
    version: 1,
    algorithmVersion: "fast-v1",
    strategy: "FAST",
    generatedAt: "2026-07-12T00:00:00.000Z",
    parameters,
    ordering: "bboxAreaDesc",
    parts,
  }
  const job: NestingJobView = {
    id: "job1",
    projectId: "proj1",
    createdByUserId: "user1",
    mode: "FAST",
    status: "DONE",
    snapshot,
    utilization: 0.5,
    wastePercent: 50,
    sheetsRequired: sheets.length,
    estimatedWeight: 1,
    estimatedCost: null,
    error: null,
    createdAt: new Date("2026-07-12T00:00:00.000Z"),
  }
  return {
    job,
    sheets: sheets.map((s, i): SheetView => ({ id: `sheet${i}`, nestingJobId: "job1", ...s })),
  }
}

const place = (partId: string, x: number, y: number, rotation = 0): Placement => ({
  partId,
  x,
  y,
  rotation,
})

describe("toSheetLayout", () => {
  it("carries sheet dimensions + margin from the run parameters (not project current params)", () => {
    const layout = toSheetLayout(
      makeJob(
        [snapshotPart("a", rect(100, 50))],
        [{ index: 0, placements: [place("a", 0, 0)], utilization: 0.1 }],
        {
          ...DEFAULT_NESTING_PARAMETERS,
          sheetWidth: 1500,
          sheetHeight: 600,
          edgeMargin: 10,
        },
      ),
    )
    expect(layout).toMatchObject({ sheetWidth: 1500, sheetHeight: 600, edgeMargin: 10 })
    expect(layout.sheets).toHaveLength(1)
  })

  it("joins each placement with its part geometry, transformed into absolute sheet space", () => {
    const layout = toSheetLayout(
      makeJob(
        [snapshotPart("a", rect(100, 50))],
        [{ index: 0, placements: [place("a", 200, 300)], utilization: 0.2 }],
      ),
    )
    const parts = layout.sheets[0]!.parts
    expect(parts).toHaveLength(1)
    expect(parts[0]!.partId).toBe("a")
    // rect placed with bbox-min at (200,300)
    expect(boundsOf(parts[0]!.polygon)).toEqual({ minX: 200, minY: 300, maxX: 300, maxY: 350 })
  })

  it("expands multiple sheets, preserving per-sheet index + utilization", () => {
    const layout = toSheetLayout(
      makeJob(
        [snapshotPart("a", rect(10, 10)), snapshotPart("b", rect(20, 20))],
        [
          { index: 0, placements: [place("a", 0, 0)], utilization: 0.3 },
          { index: 1, placements: [place("b", 5, 5)], utilization: 0.4 },
        ],
      ),
    )
    expect(layout.sheets.map((s) => s.index)).toEqual([0, 1])
    expect(layout.sheets.map((s) => s.utilization)).toEqual([0.3, 0.4])
    expect(layout.sheets[1]!.parts[0]!.partId).toBe("b")
  })

  it("skips a placement whose geometry is missing (keeps the view total)", () => {
    const layout = toSheetLayout(
      makeJob(
        [snapshotPart("a", rect(10, 10))],
        [{ index: 0, placements: [place("a", 0, 0), place("ghost", 5, 5)], utilization: 0.1 }],
      ),
    )
    expect(layout.sheets[0]!.parts.map((p) => p.partId)).toEqual(["a"])
  })

  it("a FAILED / no-sheet job yields zero sheets", () => {
    const layout = toSheetLayout(makeJob([snapshotPart("a", rect(10, 10))], []))
    expect(layout.sheets).toEqual([])
  })
})
