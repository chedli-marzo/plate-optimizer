import "server-only"

// Public surface of the storage layer (FT-030 · R2). `server-only` keeps the drivers and the
// R2 credentials out of any client bundle.
export { buildStorageKey } from "./key"
export { createStorageService } from "./factory"
export { createFsStorageDriver, type FsStorageConfig } from "./drivers/fs"
export { createR2StorageDriver, type R2StorageDeps } from "./drivers/r2"
export {
  type StorageService,
  type StorageBody,
  type PutResult,
  type StorageError,
  type StorageErrorCode,
  storageError,
} from "./types"
