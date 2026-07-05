import { describe, expect, it } from "vitest"

import { buildStorageKey } from "./key"

describe("buildStorageKey", () => {
  it("builds the expected opaque path from the server ids", () => {
    expect(buildStorageKey({ projectId: "proj_1", fileId: "file_1" })).toBe(
      "projects/proj_1/uploads/file_1.dxf",
    )
  })

  it("is deterministic — the same ids always yield the same key", () => {
    const a = buildStorageKey({ projectId: "p", fileId: "f" })
    const b = buildStorageKey({ projectId: "p", fileId: "f" })
    expect(a).toBe(b)
  })

  it("different ids yield different keys", () => {
    expect(buildStorageKey({ projectId: "p", fileId: "f1" })).not.toBe(
      buildStorageKey({ projectId: "p", fileId: "f2" }),
    )
    expect(buildStorageKey({ projectId: "p1", fileId: "f" })).not.toBe(
      buildStorageKey({ projectId: "p2", fileId: "f" }),
    )
  })

  it("carries only the server ids and the fixed extension (no caller-supplied extension)", () => {
    const key = buildStorageKey({ projectId: "p", fileId: "f" })
    expect(key).toBe("projects/p/uploads/f.dxf")
    expect(key.endsWith(".dxf")).toBe(true)
  })
})
