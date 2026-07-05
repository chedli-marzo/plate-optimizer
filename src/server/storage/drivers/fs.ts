import "server-only"

import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { err, ok } from "@/server/result"

import { type PutResult, type StorageBody, storageError, type StorageService } from "../types"

/** A missing path throws `ENOENT` — the one `fs` error we map to `NOT_FOUND` rather than a failure. */
const isNotFound = (cause: unknown): boolean =>
  (cause as NodeJS.ErrnoException | null)?.code === "ENOENT"

/**
 * Filesystem storage driver (FT-030 · R2) — the local dev + test backend. Writes each object at
 * `rootDir/<key>`, creating parents idempotently. Persists across `pnpm dev` restarts and is
 * inspectable on disk. Keys are trusted, server-generated opaque paths (see `buildStorageKey`),
 * so no traversal guard is needed. Never used in production (that's the `r2` driver).
 */
export interface FsStorageConfig {
  readonly rootDir: string
}

export const createFsStorageDriver = ({ rootDir }: FsStorageConfig): StorageService => {
  const resolve = (key: string): string => join(rootDir, key)

  return {
    async put(key: string, body: StorageBody) {
      try {
        const path = resolve(key)
        // Recursive mkdir is idempotent — no check-then-create race.
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, body)
        // The filesystem backend exposes no etag.
        return ok<PutResult>({})
      } catch (cause) {
        return err(storageError("WRITE_FAILED", cause))
      }
    },

    async delete(key: string) {
      try {
        // `force: true` makes a missing object a no-op success — idempotent delete, so the R4
        // compensating cleanup is always safe to call. Real I/O failures still throw.
        await rm(resolve(key), { force: true })
        return ok(undefined)
      } catch (cause) {
        return err(storageError("DELETE_FAILED", cause))
      }
    },

    async get(key: string) {
      try {
        // readFile returns a Buffer, which IS a Uint8Array (StorageBody) — no copy needed.
        const bytes = await readFile(resolve(key))
        return ok<StorageBody>(bytes)
      } catch (cause) {
        return err(storageError(isNotFound(cause) ? "NOT_FOUND" : "READ_FAILED", cause))
      }
    },
  }
}
