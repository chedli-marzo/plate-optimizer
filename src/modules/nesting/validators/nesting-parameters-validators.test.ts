import { describe, expect, it } from "vitest"

import { isOk } from "@/server/result"

import {
  DEFAULT_NESTING_PARAMETERS,
  type NestingParametersValues,
} from "../constants/default-nesting-parameters"
import {
  nestingParametersScopeSchema,
  validateNestingParameters,
} from "./nesting-parameters-validators"

/** A well-formed payload as the transport/form would send it — numbers as strings (z.coerce). */
const validStringInput = {
  sheetWidth: "3000",
  sheetHeight: "1500",
  sheetThickness: "3",
  material: "Steel S235",
  pricingMode: "PER_SHEET",
  pricePerSheet: "42.5",
  materialDensity: "7850",
  kerf: "0.2",
  minSpacing: "5",
  edgeMargin: "10",
  rotationMode: "STEP_90",
}

const expectInvalid = (input: unknown) => {
  const res = validateNestingParameters(input)
  expect(isOk(res)).toBe(false)
  if (!isOk(res)) expect(res.error).toBe("INVALID_FIELDS")
}

describe("validateNestingParameters", () => {
  it("coerces string inputs to numbers and accepts a full valid payload", () => {
    const res = validateNestingParameters(validStringInput)
    expect(isOk(res)).toBe(true)
    if (!isOk(res)) return
    expect(res.value).toEqual<NestingParametersValues>({
      sheetWidth: 3000,
      sheetHeight: 1500,
      sheetThickness: 3,
      material: "Steel S235",
      pricingMode: "PER_SHEET",
      pricePerSheet: 42.5,
      pricePerKg: null,
      materialDensity: 7850,
      kerf: 0.2,
      minSpacing: 5,
      edgeMargin: 10,
      rotationMode: "STEP_90",
    })
  })

  it("accepts DEFAULT_NESTING_PARAMETERS", () => {
    const res = validateNestingParameters(DEFAULT_NESTING_PARAMETERS)
    expect(isOk(res)).toBe(true)
    if (isOk(res)) expect(res.value).toEqual(DEFAULT_NESTING_PARAMETERS)
  })

  it.each([
    ["sheetWidth", "0"],
    ["sheetHeight", "-1"],
    ["sheetThickness", "0"],
    ["materialDensity", "0"],
  ])("rejects non-positive %s", (field, value) => {
    expectInvalid({ ...validStringInput, [field]: value })
  })

  it.each([["kerf"], ["minSpacing"], ["edgeMargin"]])("rejects negative %s", (field) => {
    expectInvalid({ ...validStringInput, [field]: "-1" })
  })

  it("allows zero for the non-negative constraint fields", () => {
    const res = validateNestingParameters({
      ...validStringInput,
      kerf: "0",
      minSpacing: "0",
      edgeMargin: "0",
    })
    expect(isOk(res)).toBe(true)
    if (isOk(res))
      expect([res.value.kerf, res.value.minSpacing, res.value.edgeMargin]).toEqual([0, 0, 0])
  })

  it("rejects Infinity for a dimension", () => {
    expectInvalid({ ...validStringInput, sheetWidth: Number.POSITIVE_INFINITY })
  })

  it.each([[""], ["   "], [null], [undefined]])(
    "maps empty/blank material %p to null",
    (material) => {
      const res = validateNestingParameters({ ...validStringInput, material })
      expect(isOk(res)).toBe(true)
      if (isOk(res)) expect(res.value.material).toBeNull()
    },
  )

  it("rejects material longer than the max length", () => {
    expectInvalid({ ...validStringInput, material: "x".repeat(65) })
  })

  it.each([[""], [null], [undefined]])("maps empty/absent pricePerSheet %p to null", (price) => {
    const res = validateNestingParameters({ ...validStringInput, pricePerSheet: price })
    expect(isOk(res)).toBe(true)
    if (isOk(res)) expect(res.value.pricePerSheet).toBeNull()
  })

  it("rejects a negative pricePerSheet", () => {
    expectInvalid({ ...validStringInput, pricePerSheet: "-1" })
  })

  it("rejects an unknown rotationMode", () => {
    expectInvalid({ ...validStringInput, rotationMode: "DIAGONAL" })
  })

  it.each([["NONE"], ["STEP_90"], ["FREE"]])("accepts rotationMode %s", (rotationMode) => {
    const res = validateNestingParameters({ ...validStringInput, rotationMode })
    expect(isOk(res)).toBe(true)
    if (isOk(res)) expect(res.value.rotationMode).toBe(rotationMode)
  })

  it("strips unknown fields", () => {
    const res = validateNestingParameters({ ...validStringInput, userId: "evil", id: "x" })
    expect(isOk(res)).toBe(true)
    if (isOk(res)) {
      expect("userId" in res.value).toBe(false)
      expect("id" in res.value).toBe(false)
    }
  })

  it("rejects a missing required field", () => {
    const rest: Record<string, unknown> = { ...validStringInput }
    delete rest.sheetWidth
    expectInvalid(rest)
  })
})

describe("nestingParametersScopeSchema", () => {
  const PROJECT_ID = "clh1234567890abcdefghijkl"

  it("accepts a valid projectId and strips extras", () => {
    const parsed = nestingParametersScopeSchema.safeParse({
      projectId: PROJECT_ID,
      ...validStringInput,
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data).toEqual({ projectId: PROJECT_ID })
  })

  it.each([["nope"], [""], [undefined]])("rejects a bad projectId %p", (projectId) => {
    expect(nestingParametersScopeSchema.safeParse({ projectId }).success).toBe(false)
  })
})
