import { describe, expect, it } from "vitest"

import { detectedEntityPresentation } from "./detected-entity-presentation"
import type { DetectedEntityKind } from "./domain/parsed-drawing"

const ALL_KINDS: DetectedEntityKind[] = [
  "LWPOLYLINE",
  "POLYLINE",
  "CIRCLE",
  "ELLIPSE",
  "SPLINE",
  "STITCHED",
]

describe("detectedEntityPresentation", () => {
  it("has a label + variant for every detected-entity kind", () => {
    for (const kind of ALL_KINDS) {
      expect(detectedEntityPresentation[kind]).toBeDefined()
      expect(detectedEntityPresentation[kind].labelKey).toMatch(/^parts\.entity\./)
      expect(typeof detectedEntityPresentation[kind].variant).toBe("string")
    }
  })
})
