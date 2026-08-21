import { describe, expect, it } from "vitest"

import { sheetStockErrorPresentation } from "./map-sheet-stock-error"
import type { SheetStockErrorCode } from "./services/sheet-stock.service"

describe("sheetStockErrorPresentation", () => {
  const codes: SheetStockErrorCode[] = ["INVALID_FIELDS", "NOT_FOUND", "INTERNAL"]

  it("maps every code to a status + a stock.* i18n key", () => {
    for (const code of codes) {
      expect(sheetStockErrorPresentation[code].status).toBeTypeOf("number")
      expect(sheetStockErrorPresentation[code].key).toMatch(/^stock\./)
    }
  })

  it("uses the documented status codes", () => {
    expect(sheetStockErrorPresentation.INVALID_FIELDS.status).toBe(400)
    expect(sheetStockErrorPresentation.NOT_FOUND.status).toBe(404)
    expect(sheetStockErrorPresentation.INTERNAL.status).toBe(500)
  })
})
