import "server-only"

import { DeleteObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3"

import { err, ok } from "@/server/result"

import {
  type PutResult,
  storageError,
  type StorageBody,
  type StorageError,
  type StorageService,
} from "../types"

/**
 * Cloudflare R2 storage driver (FT-030 · R2) — the production backend. R2 is S3-compatible, so
 * this uses the standard `@aws-sdk/client-s3`; **that dependency lives only in this file** (risk
 * R10). The `S3Client` is injected (built by `createStorageService`) so tests stub `send`
 * without a network or credentials.
 */
export interface R2StorageDeps {
  readonly client: S3Client
  readonly bucket: string
}

/**
 * Classify a thrown SDK error by **category**, never by matching a specific error name (that
 * list rots). A response that reached the backend carries `$metadata.httpStatusCode` → the
 * operation failed at the backend (`WRITE_FAILED`/`DELETE_FAILED`); no response (network /
 * credentials / DNS, before any HTTP status) → `SERVICE_UNAVAILABLE`.
 */
const classify = (op: "WRITE_FAILED" | "DELETE_FAILED", cause: unknown): StorageError => {
  const status = (cause as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode
  return typeof status === "number"
    ? storageError(op, cause)
    : storageError("SERVICE_UNAVAILABLE", cause)
}

export const createR2StorageDriver = ({ client, bucket }: R2StorageDeps): StorageService => ({
  async put(key: string, body: StorageBody, contentType: string) {
    try {
      const res = await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }),
      )
      return ok<PutResult>({ etag: res.ETag })
    } catch (cause) {
      return err(classify("WRITE_FAILED", cause))
    }
  },

  async delete(key: string) {
    try {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
      return ok(undefined)
    } catch (cause) {
      return err(classify("DELETE_FAILED", cause))
    }
  },
})
