import { mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createFsStorageDriver } from "./fs"

let rootDir: string
let storage: ReturnType<typeof createFsStorageDriver>

const key = "projects/p/uploads/f.dxf"
const bytes = new TextEncoder().encode("0\nSECTION\n")

beforeAll(async () => {
  rootDir = await mkdtemp(join(tmpdir(), "storage-fs-test-"))
  storage = createFsStorageDriver({ rootDir })
})

afterAll(async () => {
  await rm(rootDir, { recursive: true, force: true })
})

describe("fs storage driver", () => {
  it("put stores the bytes (creating parent dirs) and returns ok", async () => {
    const res = await storage.put(key, bytes, "application/dxf")

    expect(res.ok).toBe(true)
    const written = await readFile(join(rootDir, key))
    expect(new Uint8Array(written)).toEqual(bytes)
  })

  it("delete removes a stored object", async () => {
    await storage.put(key, bytes, "application/dxf")

    const res = await storage.delete(key)

    expect(res.ok).toBe(true)
    await expect(stat(join(rootDir, key))).rejects.toThrow()
  })

  it("delete of a missing key is idempotent (ok)", async () => {
    const res = await storage.delete("projects/none/uploads/missing.dxf")

    expect(res.ok).toBe(true)
  })

  it("get returns the stored bytes verbatim", async () => {
    await storage.put(key, bytes, "application/dxf")

    const res = await storage.get(key)

    expect(res.ok).toBe(true)
    if (res.ok) expect(new Uint8Array(res.value)).toEqual(bytes)
  })

  it("get of a missing key → NOT_FOUND", async () => {
    const res = await storage.get("projects/none/uploads/missing.dxf")

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NOT_FOUND")
  })

  it("get whose key is a directory (not a file) → READ_FAILED", async () => {
    // Store an object so its parent dir exists, then read the DIRECTORY key — readFile on a
    // directory throws EISDIR (not ENOENT), so it maps to READ_FAILED, not NOT_FOUND.
    await storage.put("dir/child.dxf", bytes, "application/dxf")

    const res = await storage.get("dir")

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("READ_FAILED")
  })

  it("put whose parent path is blocked by a file → WRITE_FAILED", async () => {
    // Write a plain file, then try to store an object *under* it — the recursive mkdir of the
    // parent fails because a file sits where a directory must be. Deterministic, cross-platform.
    await storage.put("blocker", bytes, "application/dxf")

    const res = await storage.put("blocker/child.dxf", bytes, "application/dxf")

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("WRITE_FAILED")
  })
})
