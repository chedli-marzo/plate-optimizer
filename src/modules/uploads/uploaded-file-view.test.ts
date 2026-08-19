import { describe, expect, it } from "vitest"

import type { UploadedFile } from "@/server/db"

import { toUploadedFileView } from "./uploaded-file-view"

const row: UploadedFile = {
  id: "id_1",
  projectId: "clh1234567890abcdefghijkl",
  storageKey: "projects/clh1234567890abcdefghijkl/uploads/id_1.dxf",
  originalName: "bracket.dxf",
  mimeType: "application/octet-stream",
  sizeBytes: 2048,
  status: "UPLOADED",
  parseError: null,
  createdAt: new Date("2026-07-04T12:30:00.000Z"),
  updatedAt: new Date("2026-07-04T12:30:00.000Z"),
}

describe("toUploadedFileView", () => {
  it("projects a row to the client-safe view", () => {
    expect(toUploadedFileView(row)).toEqual({
      id: "id_1",
      name: "bracket.dxf",
      sizeBytes: 2048,
      status: "UPLOADED",
      parseError: null,
      createdAt: "2026-07-04T12:30:00.000Z",
    })
  })

  it("omits storageKey (internal, private-bucket path)", () => {
    expect(toUploadedFileView(row)).not.toHaveProperty("storageKey")
  })

  it("exposes the user-safe parseError token for a FAILED file (FT-040 · R6)", () => {
    const failed: UploadedFile = { ...row, status: "FAILED", parseError: "UNREADABLE" }
    expect(toUploadedFileView(failed).parseError).toBe("UNREADABLE")
  })

  it("serializes createdAt as an ISO string", () => {
    expect(toUploadedFileView(row).createdAt).toBe("2026-07-04T12:30:00.000Z")
  })
})
