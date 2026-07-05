import { DeleteObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { createS3StorageDriver } from "./s3"

// A minimal stand-in for the injected S3Client — the driver only calls `send`. Casting keeps
// the real types at the boundary without constructing a network client. The driver is backend-
// agnostic (AWS S3 or Cloudflare R2), so this suite covers both.
const send = vi.fn()
const client = { send } as unknown as S3Client
const storage = createS3StorageDriver({ client, bucket: "test-bucket" })

const bytes = new TextEncoder().encode("0\nSECTION\n")

beforeEach(() => {
  vi.clearAllMocks()
})

describe("s3 storage driver", () => {
  it("put issues a PutObjectCommand with the right fields and surfaces the ETag", async () => {
    send.mockResolvedValue({ ETag: '"abc123"' })

    const res = await storage.put("projects/p/uploads/f.dxf", bytes, "application/dxf")

    expect(res.ok).toBe(true)
    if (res.ok) expect(res.value.etag).toBe('"abc123"')
    const command = send.mock.lastCall?.[0]
    expect(command).toBeInstanceOf(PutObjectCommand)
    if (command instanceof PutObjectCommand) {
      expect(command.input).toMatchObject({
        Bucket: "test-bucket",
        Key: "projects/p/uploads/f.dxf",
        Body: bytes,
        ContentType: "application/dxf",
      })
    }
  })

  it("delete issues a DeleteObjectCommand and returns ok", async () => {
    send.mockResolvedValue({})

    const res = await storage.delete("projects/p/uploads/f.dxf")

    expect(res.ok).toBe(true)
    const command = send.mock.lastCall?.[0]
    expect(command).toBeInstanceOf(DeleteObjectCommand)
    if (command instanceof DeleteObjectCommand) {
      expect(command.input).toMatchObject({
        Bucket: "test-bucket",
        Key: "projects/p/uploads/f.dxf",
      })
    }
  })

  it("maps a reached-backend failure (has httpStatusCode) to WRITE_FAILED", async () => {
    send.mockRejectedValue({ name: "InternalError", $metadata: { httpStatusCode: 500 } })

    const res = await storage.put("k", bytes, "application/dxf")

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.code).toBe("WRITE_FAILED")
      expect(res.error.cause).toBeDefined()
      expect(res.error.message).not.toContain("500") // safe message only
    }
  })

  it("maps a no-response failure (network/creds, no httpStatusCode) to SERVICE_UNAVAILABLE", async () => {
    send.mockRejectedValue(new Error("getaddrinfo ENOTFOUND"))

    const res = await storage.delete("k")

    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("SERVICE_UNAVAILABLE")
  })
})
