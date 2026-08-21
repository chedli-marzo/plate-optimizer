import { describe, expect, it } from "vitest"

import { BENCHMARK_CORPUS, TRUE_SHAPE_CORPUS } from "./corpus"

/**
 * Corpus integrity (FT-140/FT-170) — guards the invariants the harness relies on: non-empty, unique names,
 * valid parts, and every part fits the usable sheet in some orientation so a set never trips
 * `PART_TOO_LARGE` (which would make the benchmark measure a failed run instead of a layout). Both the FAST
 * baseline corpus and the FT-170 true-shape comparison corpus must hold the invariants.
 */
describe.each([
  ["BENCHMARK_CORPUS", BENCHMARK_CORPUS],
  ["TRUE_SHAPE_CORPUS", TRUE_SHAPE_CORPUS],
] as const)("%s", (_name, corpus) => {
  it("is non-empty with unique set names", () => {
    expect(corpus.length).toBeGreaterThan(0)
    const names = corpus.map((s) => s.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it("every part is valid and fits the usable sheet in some orientation", () => {
    for (const set of corpus) {
      const { sheetWidth, sheetHeight, edgeMargin } = set.parameters
      const usableW = sheetWidth - 2 * edgeMargin
      const usableH = sheetHeight - 2 * edgeMargin
      expect(set.parts.length).toBeGreaterThan(0)

      for (const part of set.parts) {
        expect(part.quantity).toBeGreaterThanOrEqual(1)
        expect(part.polygon.length).toBeGreaterThanOrEqual(3)

        const w = part.boundingBox.maxX - part.boundingBox.minX
        const h = part.boundingBox.maxY - part.boundingBox.minY
        expect(w).toBeGreaterThan(0)
        expect(h).toBeGreaterThan(0)

        // Fits if the smaller side ≤ smaller usable side and larger ≤ larger (allows a 90° swap).
        const fits =
          Math.min(w, h) <= Math.min(usableW, usableH) &&
          Math.max(w, h) <= Math.max(usableW, usableH)
        expect(fits, `${set.name}/${part.partId} must fit the usable sheet`).toBe(true)
      }
    }
  })
})
