import { describe, expect, it } from "vitest"

import { validateSheetStock } from "./sheet-stock-validators"

const valid = {
  label: "Machine A",
  width: "2000",
  height: "1000",
  thickness: "3",
  material: "Steel",
  pricePerSheet: "50",
}

describe("validateSheetStock", () => {
  it("coerces string inputs and defaults isActive to true", () => {
    const res = validateSheetStock(valid)
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value).toMatchObject({
        label: "Machine A",
        width: 2000,
        height: 1000,
        thickness: 3,
        material: "Steel",
        pricePerSheet: 50,
        isActive: true,
      })
    }
  })

  it("treats an empty price as null (not priced)", () => {
    const res = validateSheetStock({ ...valid, pricePerSheet: "" })
    expect(res.ok && res.value.pricePerSheet).toBeNull()
  })

  it("trims and requires a label", () => {
    expect(validateSheetStock({ ...valid, label: "   " }).ok).toBe(false)
  })

  it("rejects non-positive dimensions", () => {
    expect(validateSheetStock({ ...valid, width: "0" }).ok).toBe(false)
    expect(validateSheetStock({ ...valid, thickness: "-2" }).ok).toBe(false)
  })

  it("requires a material", () => {
    expect(validateSheetStock({ ...valid, material: "" }).ok).toBe(false)
  })

  it("strips unexpected fields (id/userId never forwarded)", () => {
    const res = validateSheetStock({ ...valid, id: "x", userId: "y" })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect("id" in res.value).toBe(false)
      expect("userId" in res.value).toBe(false)
    }
  })
})
