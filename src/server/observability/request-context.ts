import "server-only"

import { AsyncLocalStorage } from "node:async_hooks"

/**
 * Per-request context (FT-000 · R8, ADR-013) — Node only.
 *
 * Holds the `requestId` for the duration of a request via `AsyncLocalStorage`, so the
 * server logger can read it synchronously (`getRequestId`) without threading it
 * through every call. `AsyncLocalStorage` is Node-only — this module is `server-only`
 * and must never reach the client or Edge bundle.
 */
interface RequestStore {
  requestId: string
}

const storage = new AsyncLocalStorage<RequestStore>()

export const runWithRequestId = <T>(requestId: string, fn: () => T): T =>
  storage.run({ requestId }, fn)

export const getRequestId = (): string | undefined => storage.getStore()?.requestId
