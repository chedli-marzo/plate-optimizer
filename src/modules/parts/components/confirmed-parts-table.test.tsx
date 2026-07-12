// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import type { ConfirmedPartView } from "../repositories/confirmed-part.repository"
import { ConfirmedPartsTable } from "./confirmed-parts-table"

/**
 * FT-040 · R6 · C3. The table renders one row per confirmed part (with edit + delete controls) and the
 * pre-confirm empty state when the list is empty. Row order is the service's — passed through unchanged.
 */
const PROJECT = "clh1234567890abcdefghijkl"
const noopUpdate = vi.fn(async () => ({ ok: true as const }))
const noopDelete = vi.fn(async () => ({ ok: true as const }))

const part = (id: string, material: string): ConfirmedPartView => ({
  id,
  projectId: PROJECT,
  originDetectedHandle: null,
  polygon: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 5 },
  ],
  boundingBox: { minX: 0, minY: 0, maxX: 10, maxY: 5 },
  quantity: 2,
  thickness: 3,
  material,
  rotation: 0,
  createdAt: new Date("2026-07-04T00:00:00.000Z"),
  updatedAt: new Date("2026-07-04T00:00:00.000Z"),
})

afterEach(cleanup)

describe("ConfirmedPartsTable", () => {
  it("renders a row per confirmed part with edit + delete", () => {
    render(
      <ConfirmedPartsTable
        parts={[part("cp_1", "steel"), part("cp_2", "aluminium")]}
        projectId={PROJECT}
        updateAction={noopUpdate}
        deleteAction={noopDelete}
      />,
    )
    expect(screen.getByText("steel")).toBeTruthy()
    expect(screen.getByText("aluminium")).toBeTruthy()
    expect(screen.getAllByText("confirmed.edit")).toHaveLength(2)
    expect(screen.getAllByText("confirmed.delete")).toHaveLength(2)
  })

  it("renders the empty state when there are no confirmed parts", () => {
    render(
      <ConfirmedPartsTable
        parts={[]}
        projectId={PROJECT}
        updateAction={noopUpdate}
        deleteAction={noopDelete}
      />,
    )
    expect(screen.getByText("confirmed.empty")).toBeTruthy()
    expect(screen.queryByText("confirmed.edit")).toBeNull()
  })
})
