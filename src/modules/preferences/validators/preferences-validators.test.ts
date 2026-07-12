import { describe, expect, it } from "vitest"

import { isOk } from "@/server/result"

import {
  DEFAULT_USER_PREFERENCES,
  type UserPreferencesValues,
} from "../constants/default-preferences"
import { validateUserPreferences } from "./preferences-validators"

/**
 * Unit tests for the user-preference validator (FT-090) — coercion of the form's string inputs,
 * finiteness/non-negative guards on the cutting defaults, the `units` enum, and the single
 * `INVALID_FIELDS` failure token. Mirrors `nesting-parameters-validators.test.ts`.
 */

/** A well-formed payload as the settings form would send it — numbers as strings (z.coerce). */
const validStringInput = {
  defaultKerf: "0.2",
  defaultMinSpacing: "5",
  defaultEdgeMargin: "10",
  units: "MM",
}

const expectInvalid = (input: unknown) => {
  const res = validateUserPreferences(input)
  expect(isOk(res)).toBe(false)
  if (!isOk(res)) expect(res.error).toBe("INVALID_FIELDS")
}

describe("validateUserPreferences", () => {
  it("coerces string inputs to numbers and accepts a full valid payload", () => {
    const res = validateUserPreferences(validStringInput)
    expect(isOk(res)).toBe(true)
    if (!isOk(res)) return
    expect(res.value).toEqual<UserPreferencesValues>({
      defaultKerf: 0.2,
      defaultMinSpacing: 5,
      defaultEdgeMargin: 10,
      units: "MM",
    })
  })

  it("accepts DEFAULT_USER_PREFERENCES", () => {
    const res = validateUserPreferences(DEFAULT_USER_PREFERENCES)
    expect(isOk(res)).toBe(true)
    if (isOk(res)) expect(res.value).toEqual(DEFAULT_USER_PREFERENCES)
  })

  it("accepts IN as a unit", () => {
    const res = validateUserPreferences({ ...validStringInput, units: "IN" })
    expect(isOk(res)).toBe(true)
    if (isOk(res)) expect(res.value.units).toBe("IN")
  })

  it("strips unknown client fields (e.g. a forged userId)", () => {
    const res = validateUserPreferences({ ...validStringInput, userId: "hacker", id: "x" })
    expect(isOk(res)).toBe(true)
    if (isOk(res)) expect(res.value).toEqual(DEFAULT_USER_PREFERENCES)
  })

  it.each([
    ["defaultKerf", "-1"],
    ["defaultMinSpacing", "-0.001"],
    ["defaultEdgeMargin", "-5"],
    ["defaultKerf", "Infinity"],
    ["defaultKerf", "abc"],
  ])("rejects a non-negative-finite violation on %s = %s", (field, value) => {
    expectInvalid({ ...validStringInput, [field]: value })
  })

  it("rejects an unknown unit", () => {
    expectInvalid({ ...validStringInput, units: "CM" })
  })

  it("rejects a missing field", () => {
    expectInvalid({ defaultKerf: "0.2", defaultMinSpacing: "5", units: "MM" })
  })
})
