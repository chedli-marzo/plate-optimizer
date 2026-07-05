import { describe, expect, it } from "vitest"

import { formatBytes } from "./format-bytes"

// Pin the locale so grouping/decimal separators are deterministic across CI environments.
const en = "en-US"

describe("formatBytes", () => {
  it("shows whole bytes with no decimals", () => {
    expect(formatBytes(0, en)).toBe("0 B")
    expect(formatBytes(1, en)).toBe("1 B")
    expect(formatBytes(1023, en)).toBe("1,023 B")
  })

  it("scales into KB / MB / GB with one decimal", () => {
    expect(formatBytes(1024, en)).toBe("1 KB")
    expect(formatBytes(1536, en)).toBe("1.5 KB")
    expect(formatBytes(1024 * 1024, en)).toBe("1 MB")
    expect(formatBytes(Math.round(2.5 * 1024 * 1024), en)).toBe("2.5 MB")
    expect(formatBytes(1024 * 1024 * 1024, en)).toBe("1 GB")
  })

  it("caps at GB (no larger unit)", () => {
    expect(formatBytes(5 * 1024 * 1024 * 1024, en)).toBe("5 GB")
  })

  it("defends against bad input", () => {
    expect(formatBytes(Number.NaN, en)).toBe("0 B")
    expect(formatBytes(-100, en)).toBe("0 B")
    expect(formatBytes(Number.POSITIVE_INFINITY, en)).toBe("0 B")
  })
})
