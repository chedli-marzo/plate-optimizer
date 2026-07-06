import "server-only"

import { S3Client, type S3ClientConfig } from "@aws-sdk/client-s3"

import type { Env } from "@/config/env"

import { createFsStorageDriver } from "./drivers/fs"
import { createS3StorageDriver } from "./drivers/s3"
import type { StorageService } from "./types"

/**
 * Composition of the storage layer (FT-030 · R2) — picks the driver from `env.STORAGE_DRIVER`.
 * Called once in `server/di.ts`; tests build a driver directly instead.
 *
 * `r2` and `s3` share the one S3-compatible driver; only the `S3Client` config differs, and both
 * shapes come from the provider-neutral `STORAGE_*` env (validated per-driver in `env.ts`):
 *   - **region** — a real region for S3 (required); `"auto"` for R2 (which ignores it).
 *   - **endpoint** — R2's account endpoint; omitted for S3 (the SDK derives it from the region).
 *   - **credentials** — passed when present; omitted for S3 to fall back to the AWS default
 *     provider chain (IAM roles). R2 always supplies static keys.
 */
export const createStorageService = (env: Env): StorageService => {
  if (env.STORAGE_DRIVER === "r2" || env.STORAGE_DRIVER === "s3") {
    // Belt-and-suspenders with the env `superRefine`: narrows the optional STORAGE_* types AND
    // guards against a cloud driver that somehow reached here without a bucket.
    if (!env.STORAGE_BUCKET) {
      throw new Error(`STORAGE_DRIVER=${env.STORAGE_DRIVER} requires STORAGE_BUCKET`)
    }

    const config: S3ClientConfig = { region: env.STORAGE_REGION ?? "auto" }
    if (env.STORAGE_ENDPOINT) config.endpoint = env.STORAGE_ENDPOINT
    if (env.STORAGE_ACCESS_KEY_ID && env.STORAGE_SECRET_ACCESS_KEY) {
      config.credentials = {
        accessKeyId: env.STORAGE_ACCESS_KEY_ID,
        secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
      }
    }

    return createS3StorageDriver({ client: new S3Client(config), bucket: env.STORAGE_BUCKET })
  }

  return createFsStorageDriver({ rootDir: env.LOCAL_STORAGE_DIR })
}
