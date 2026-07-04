import { describe, expect, it } from "vitest"

import type { ListQuery } from "../domain/project.types"
import {
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
  projectValidators,
  type ProjectListQueryInput,
} from "./project-validators"

/**
 * Unit tests for {@link projectValidators} (FT-020 · R3). Payload well-formedness only —
 * ownership, the status machine, and cursor decoding are asserted elsewhere (R2). The
 * `listQuery` schema is the single string→typed parse boundary for R4's URL search params,
 * so its coercion + bounds are the load-bearing cases here.
 */

const A_CUID = "clh1234567890abcdefghijkl"

describe("create / rename (name)", () => {
  for (const [label, schema] of [
    ["create", projectValidators.create],
    ["rename", projectValidators.rename],
  ] as const) {
    it(`${label}: trims and accepts a valid name`, () => {
      const result = schema.safeParse({ name: "  Bracket batch  " })
      expect(result.success).toBe(true)
      if (result.success) expect(result.data.name).toBe("Bracket batch")
    })

    it(`${label}: rejects an empty or whitespace-only name`, () => {
      expect(schema.safeParse({ name: "" }).success).toBe(false)
      expect(schema.safeParse({ name: "   " }).success).toBe(false)
    })

    it(`${label}: rejects a name longer than 120 chars after trim`, () => {
      expect(schema.safeParse({ name: "x".repeat(121) }).success).toBe(false)
      expect(schema.safeParse({ name: "x".repeat(120) }).success).toBe(true)
    })

    it(`${label}: strips unknown fields (no client-supplied userId/status leaks through)`, () => {
      const result = schema.safeParse({ name: "Job", userId: "attacker", status: "NESTED" })
      expect(result.success).toBe(true)
      if (result.success) expect(result.data).toEqual({ name: "Job" })
    })
  }
})

describe("idParam", () => {
  it("accepts a cuid", () => {
    expect(projectValidators.idParam.safeParse({ id: A_CUID }).success).toBe(true)
  })

  it("rejects a non-cuid or empty id", () => {
    expect(projectValidators.idParam.safeParse({ id: "not-a-cuid" }).success).toBe(false)
    expect(projectValidators.idParam.safeParse({ id: "" }).success).toBe(false)
    expect(projectValidators.idParam.safeParse({}).success).toBe(false)
  })
})

describe("listQuery", () => {
  it("applies defaults on an empty input", () => {
    const result = projectValidators.listQuery.safeParse({})
    expect(result.success).toBe(true)
    if (result.success) expect(result.data).toEqual({ filter: "active", limit: DEFAULT_LIST_LIMIT })
  })

  it("coerces limit from a string (URL search param)", () => {
    const result = projectValidators.listQuery.safeParse({ limit: "30" })
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.limit).toBe(30)
  })

  it("rejects out-of-range / non-integer / non-numeric limit (bound, never clamp)", () => {
    for (const limit of [0, -1, 1.5, MAX_LIST_LIMIT + 1, "abc"]) {
      expect(projectValidators.listQuery.safeParse({ limit }).success).toBe(false)
    }
    expect(projectValidators.listQuery.safeParse({ limit: MAX_LIST_LIMIT }).success).toBe(true)
  })

  it("rejects an unknown filter", () => {
    expect(projectValidators.listQuery.safeParse({ filter: "everything" }).success).toBe(false)
  })

  it("accepts an omitted or non-empty cursor, rejects an empty-string cursor", () => {
    expect(projectValidators.listQuery.safeParse({ cursor: "abc123" }).success).toBe(true)
    expect(projectValidators.listQuery.safeParse({ cursor: "" }).success).toBe(false)
    const omitted = projectValidators.listQuery.safeParse({})
    if (omitted.success) expect(omitted.data.cursor).toBeUndefined()
  })

  it("produces the domain ListQuery contract the service consumes (no adapter needed)", () => {
    const parsed = projectValidators.listQuery.parse({}) satisfies ProjectListQueryInput
    // Assignable to the shared domain type — the compile check that R4 forwards it directly.
    const asDomain: ListQuery = parsed
    expect(asDomain.filter).toBe("active")
  })
})
