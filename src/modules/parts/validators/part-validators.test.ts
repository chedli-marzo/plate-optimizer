import { describe, expect, it } from "vitest"

import { validateConfirmPartFields } from "./part-validators"

const valid = { quantity: 2, thickness: 3.5, material: "steel", rotation: 90 }

describe("validateConfirmPartFields", () => {
  it("accepts a well-formed field set", () => {
    const res = validateConfirmPartFields(valid)
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value).toEqual(valid)
  })

  it("coerces numeric strings (transport sends strings)", () => {
    const res = validateConfirmPartFields({ ...valid, quantity: "2", rotation: "90" })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.quantity).toBe(2)
  })

  it("strips unknown fields (a client-supplied polygon never reaches the service)", () => {
    const res = validateConfirmPartFields({ ...valid, polygon: [{ x: 0, y: 0 }] })
    expect(res.ok).toBe(true)
    if (res.ok) expect("polygon" in res.value).toBe(false)
  })

  it.each([
    ["quantity < 1", { ...valid, quantity: 0 }],
    ["quantity non-int", { ...valid, quantity: 1.5 }],
    ["thickness = 0", { ...valid, thickness: 0 }],
    ["thickness negative", { ...valid, thickness: -1 }],
    ["thickness Infinity", { ...valid, thickness: Number.POSITIVE_INFINITY }],
    ["material empty", { ...valid, material: "   " }],
    ["material too long", { ...valid, material: "x".repeat(65) }],
    ["rotation negative", { ...valid, rotation: -1 }],
    ["rotation = 360", { ...valid, rotation: 360 }],
    ["rotation Infinity", { ...valid, rotation: Number.POSITIVE_INFINITY }],
  ])("rejects %s → INVALID_FIELDS", (_label, input) => {
    const res = validateConfirmPartFields(input)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe("INVALID_FIELDS")
  })
})
