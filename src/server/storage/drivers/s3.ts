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
 * S3-compatible object-storage driver (FT-030 · R2) — the production backend. Works against **AWS
 * S3 or Cloudflare R2** (both speak the S3 API), so it uses the standard `@aws-sdk/client-s3`;
 * **that dependency lives only in this file** (risk R10). The backend is chosen by config in
 * `createStorageService`, which builds the `S3Client` (region/endpoint/credentials) and injects it
 * here — so this driver is provider-agnostic and tests stub `send` without a network or credentials.
 */
export interface S3StorageDeps {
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

export const createS3StorageDriver = ({ client, bucket }: S3StorageDeps): StorageService => ({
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
