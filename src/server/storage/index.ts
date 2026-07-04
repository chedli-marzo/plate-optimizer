import "server-only"

// Public surface of the storage layer (FT-030 · R2). `server-only` keeps the drivers (and,
// from C2, the R2 credentials) out of any client bundle. `createStorageService(env)` + the R2
// driver land in C2.
export { buildStorageKey } from "./key"
export { createFsStorageDriver, type FsStorageConfig } from "./drivers/fs"
export {
  type StorageService,
  type StorageBody,
  type PutResult,
  type StorageError,
  type StorageErrorCode,
  storageError,
} from "./types"
