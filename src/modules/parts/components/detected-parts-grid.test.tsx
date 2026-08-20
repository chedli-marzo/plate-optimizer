// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import type { DetectedPartView } from "../repositories/detected-part.repository"
import { DetectedPartsGrid } from "./detected-parts-grid"

/**
 * FT-040 · R6 · C2. The grid renders one card per detected part; an empty list on a PARSED file is a
 * success empty state, not an error.
 */
const PROJECT = "clh1234567890abcdefghijkl"
const noopAction = vi.fn(async () => ({ ok: true as const, id: "cp_1" }))

const part = (id: string): DetectedPartView => ({
  id,
  uploadedFileId: "file_1",
  polygon: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 5 },
  ],
  boundingBox: { minX: 0, minY: 0, maxX: 10, maxY: 5 },
  sourceEntityType: "LWPOLYLINE",
  sourceEntityHandle: "A1",
  sourceEntityHandles: ["A1"],
  createdAt: new Date("2026-07-04T00:00:00.000Z"),
})

afterEach(cleanup)

describe("DetectedPartsGrid", () => {
  it("renders a card (with a confirm trigger) per part", () => {
    render(
      <DetectedPartsGrid
        parts={[part("dp_1"), part("dp_2")]}
        projectId={PROJECT}
        action={noopAction}
      />,
    )
    expect(screen.getAllByText("detected.confirm")).toHaveLength(2)
  })

  it("renders the success empty state for a parsed-but-empty file", () => {
    render(<DetectedPartsGrid parts={[]} projectId={PROJECT} action={noopAction} />)
    expect(screen.getByText("detected.empty")).toBeTruthy()
    expect(screen.queryByText("detected.confirm")).toBeNull()
  })
})
