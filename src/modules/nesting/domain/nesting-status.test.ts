import { describe, expect, it } from "vitest"

import type { ProjectStatus } from "@/server/db"

import { canNest } from "./nesting-status"

/** `canNest` (FT-060 · R5): nestable at/after PARTS_READY (re-nest allowed); not before. */
describe("canNest", () => {
  it.each([
    ["PARTS_READY", true],
    ["NESTED", true],
    ["REPORT_READY", true],
    ["DRAFT", false],
    ["FILES_UPLOADED", false],
  ] as [ProjectStatus, boolean][])("%s → %s", (status, expected) => {
    expect(canNest(status)).toBe(expected)
  })
})
