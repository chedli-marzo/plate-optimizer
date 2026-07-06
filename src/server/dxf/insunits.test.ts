import { describe, expect, it } from "vitest"

import { insunitsToMm } from "./insunits"

describe("insunitsToMm", () => {
  it("maps known unit codes to their mm factor", () => {
    expect(insunitsToMm(4)).toBe(1) // millimetre
    expect(insunitsToMm(5)).toBe(10) // centimetre
    expect(insunitsToMm(6)).toBe(1000) // metre
    expect(insunitsToMm(1)).toBe(25.4) // inch
    expect(insunitsToMm(2)).toBeCloseTo(304.8) // foot
  })

  it("assumes mm (factor 1) for unitless / absent / unknown codes", () => {
    expect(insunitsToMm(0)).toBe(1) // unitless
    expect(insunitsToMm(undefined)).toBe(1) // $INSUNITS absent
    expect(insunitsToMm(999)).toBe(1) // unknown code
  })
})
