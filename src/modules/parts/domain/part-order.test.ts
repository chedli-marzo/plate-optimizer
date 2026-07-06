import { describe, expect, it } from "vitest"

import { bySourceEntityHandle } from "./part-order"

const h = (sourceEntityHandle: string) => ({ sourceEntityHandle })

describe("bySourceEntityHandle", () => {
  it("orders by UTF-16 code unit (lexicographic, not numeric-hex)", () => {
    const sorted = [h("A"), h("10"), h("2")].sort(bySourceEntityHandle)
    expect(sorted.map((x) => x.sourceEntityHandle)).toEqual(["10", "2", "A"])
  })

  it("returns 0 for equal handles so a stable sort preserves input order", () => {
    const a = { sourceEntityHandle: "2A", tag: "first" }
    const b = { sourceEntityHandle: "2A", tag: "second" }
    expect(bySourceEntityHandle(a, b)).toBe(0)
    expect([a, b].sort(bySourceEntityHandle).map((x) => x.tag)).toEqual(["first", "second"])
  })

  it("is locale-independent — a fixed input yields one deterministic order", () => {
    const handles = ["1FF", "2A", "10", "B", "a"]
    const once = [...handles].map(h).sort(bySourceEntityHandle)
    const twice = [...handles].map(h).sort(bySourceEntityHandle)
    expect(once).toEqual(twice)
    // Lowercase 'a' (0x61) sorts after uppercase 'B' (0x42) — pure code-unit order, no case folding.
    expect(once.map((x) => x.sourceEntityHandle)).toEqual(["10", "1FF", "2A", "B", "a"])
  })
})
