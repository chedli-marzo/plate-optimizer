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
      createdAt: "2026-07-04T12:30:00.000Z",
    })
  })

  it("omits storageKey and parseError (internal fields)", () => {
    const view = toUploadedFileView(row)
    expect(view).not.toHaveProperty("storageKey")
    expect(view).not.toHaveProperty("parseError")
  })

  it("serializes createdAt as an ISO string", () => {
    expect(toUploadedFileView(row).createdAt).toBe("2026-07-04T12:30:00.000Z")
  })
})
