import "server-only"

import { S3Client } from "@aws-sdk/client-s3"

import type { Env } from "@/config/env"

import { createFsStorageDriver } from "./drivers/fs"
import { createR2StorageDriver } from "./drivers/r2"
import type { StorageService } from "./types"

/**
 * Composition of the storage layer (FT-030 · R2) — picks the driver from `env.STORAGE_DRIVER`.
 * Called once in `server/di.ts`; tests build a driver directly instead.
 */
export const createStorageService = (env: Env): StorageService => {
  if (env.STORAGE_DRIVER === "r2") {
    // Belt-and-suspenders with the env `superRefine`: narrows the optional R2_* types AND
    // guards against a driver=r2 config that somehow reached here without them.
    if (!env.R2_ENDPOINT || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET) {
      throw new Error(
        "STORAGE_DRIVER=r2 requires R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET",
      )
    }
    const client = new S3Client({
      region: "auto",
      endpoint: env.R2_ENDPOINT,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    })
    return createR2StorageDriver({ client, bucket: env.R2_BUCKET })
  }

  return createFsStorageDriver({ rootDir: env.LOCAL_STORAGE_DIR })
}
