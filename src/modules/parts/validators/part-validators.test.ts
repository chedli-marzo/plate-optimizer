import { describe, expect, it } from "vitest"

import {
  parseRequestSchema,
  partsListQuerySchema,
  validateConfirmPartFields,
} from "./part-validators"

const CUID = "clh1234567890abcdefghijkl"
const OTHER_CUID = "clh0000000000abcdefghijkl"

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

describe("parseRequestSchema", () => {
  it("accepts a cuid fileId and strips extras", () => {
    const res = parseRequestSchema.safeParse({ fileId: CUID, userId: "hacker", polygon: [] })
    expect(res.success).toBe(true)
    if (res.success) expect(res.data).toEqual({ fileId: CUID })
  })

  it("rejects a non-cuid fileId", () => {
    expect(parseRequestSchema.safeParse({ fileId: "not-a-cuid" }).success).toBe(false)
    expect(parseRequestSchema.safeParse({}).success).toBe(false)
  })

  // Regression: file ids are cuid2 (24 chars, any leading letter — minted by the uploads service via
  // @paralleldrive/cuid2), not the Prisma cuid1 used for project/part ids. A v1-only validator 400'd
  // every real parse ("Identifiant invalide.").
  it("accepts a real cuid2 fileId (uploads-minted, 24 chars, non-c leading)", () => {
    for (const id of ["deoj32n5unn8iwhaj0kgf4hr", "wtjfk7e5kjgrtwbt5civ1ng1"]) {
      expect(parseRequestSchema.safeParse({ fileId: id }).success).toBe(true)
    }
  })

  it("still accepts a cuid1 id and rejects malformed shapes", () => {
    expect(parseRequestSchema.safeParse({ fileId: "cmr6d6pc80000s2tw5l3irbwo" }).success).toBe(true)
    for (const bad of ["short", "has-a-dash-in-it-000000000", "UPPER_AND_symbols!!"]) {
      expect(parseRequestSchema.safeParse({ fileId: bad }).success).toBe(false)
    }
  })
})

describe("partsListQuerySchema (exclusive-or scope)", () => {
  it("accepts exactly one of fileId / projectId", () => {
    expect(partsListQuerySchema.safeParse({ fileId: CUID }).success).toBe(true)
    expect(partsListQuerySchema.safeParse({ projectId: CUID }).success).toBe(true)
  })

  it("rejects both", () => {
    expect(partsListQuerySchema.safeParse({ fileId: CUID, projectId: OTHER_CUID }).success).toBe(
      false,
    )
  })

  it("rejects neither", () => {
    expect(partsListQuerySchema.safeParse({}).success).toBe(false)
  })
})
