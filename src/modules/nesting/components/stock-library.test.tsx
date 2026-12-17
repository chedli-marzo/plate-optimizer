// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import type { SheetStockView } from "../services/sheet-stock.service"
import { StockLibrary } from "./stock-library"

/**
 * FT-160 · R2. The library renders one row per stock format (with edit + delete controls) and the
 * first-run empty state when the list is empty. Row order is the service's — passed through unchanged.
 */
const noop = vi.fn(async () => ({ ok: true as const }))

const row = (id: string, over: Partial<SheetStockView> = {}): SheetStockView => ({
  id,
  userId: "u1",
  label: `Format ${id}`,
  width: 2000,
  height: 1000,
  thickness: 3,
  material: "Steel",
  pricePerSheet: 50,
  isActive: true,
  createdAt: new Date("2026-08-21T00:00:00.000Z"),
  updatedAt: new Date("2026-08-21T00:00:00.000Z"),
  ...over,
})

afterEach(cleanup)

describe("StockLibrary", () => {
  it("renders a row per stock format with size, material, and status", () => {
    render(
      <StockLibrary
        stock={[row("a"), row("b", { width: 1500, isActive: false, pricePerSheet: null })]}
        createAction={noop}
        updateAction={noop}
        deleteAction={noop}
      />,
    )
    expect(screen.getByText("Format a")).toBeTruthy()
    expect(screen.getByText("Format b")).toBeTruthy()
    expect(screen.getByText("2000 × 1000")).toBeTruthy()
    expect(screen.getByText("status.active")).toBeTruthy()
    expect(screen.getByText("status.inactive")).toBeTruthy()
    // one delete trigger per row (the echo-mock returns the bare key "delete").
    expect(screen.getAllByText("delete")).toHaveLength(2)
    expect(screen.getAllByText("edit")).toHaveLength(2)
  })

  it("renders the empty state when the library is empty", () => {
    render(<StockLibrary stock={[]} createAction={noop} updateAction={noop} deleteAction={noop} />)
    expect(screen.getByText("empty")).toBeTruthy()
    expect(screen.queryByText("delete")).toBeNull()
  })
})
