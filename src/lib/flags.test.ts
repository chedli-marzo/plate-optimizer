import { describe, expect, it } from "vitest"

import { createFeatureFlagService, defaultFlags, featureFlags } from "./flags"

describe("feature flags", () => {
  it("returns the configured value for each flag", () => {
    const service = createFeatureFlagService({
      accurateNesting: true,
      aiPdfParsing: false,
      dxfExport: true,
    })
    expect(service.isEnabled("accurateNesting")).toBe(true)
    expect(service.isEnabled("aiPdfParsing")).toBe(false)
    expect(service.isEnabled("dxfExport")).toBe(true)
  })

  it("defaults all seed flags to off", () => {
    expect(defaultFlags).toEqual({
      accurateNesting: false,
      aiPdfParsing: false,
      dxfExport: false,
    })
    expect(featureFlags.isEnabled("accurateNesting")).toBe(false)
  })

  it("exposes an immutable snapshot via all()", () => {
    const snapshot = featureFlags.all()
    expect(Object.isFrozen(snapshot)).toBe(true)
  })

  it("rejects unknown flags at compile time", () => {
    // @ts-expect-error unknown flag is not assignable to FeatureFlag
    expect(featureFlags.isEnabled("nope")).toBeUndefined()
  })
})
