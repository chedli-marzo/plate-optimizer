import "server-only"

import type { ProjectStatus, UploadedFile } from "@/server/db"
import { logger } from "@/server/observability/logger"
import { err, ok, type Result } from "@/server/result"
import { buildStorageKey, type StorageService } from "@/server/storage"

import type { UploadedFileRepository } from "../repositories/uploaded-file.repository"
import {
  DXF_CONTENT_TYPE,
  type FileRejectionReason,
  type UploadLimits,
  validateFileCount,
  validateUploadFile,
} from "../validators"

/**
 * Upload service (FT-030 · R4) — orchestrates **validate → store → persist → advance** over the
 * validators, the `StorageService`, and the project (owner-checked via a narrow port). Consumed by
 * the route + Server Action (R5) as thin adapters.
 *
 * **Ownership is transitive through the project:** every method resolves the parent project through
 * `projects` (owner-scoped → `NOT_FOUND` on foreign/missing) before any file query. `UploadedFile`
 * has no owner column; the repo is project-scoped.
 *
 * **Partial success is a business requirement:** per-file validation/storage failures are collected
 * in `rejected[]` (not a whole-request error), so one bad file never sinks the batch. Whole-request
 * `UploadError` is reserved for project/count/infra failures.
 */

export type UploadErrorCode = "NOT_FOUND" | "NO_FILES" | "TOO_MANY_FILES" | "INTERNAL"

export interface UploadError {
  readonly code: UploadErrorCode
  /** Original cause for server-side logging only — never sent to a client. */
  readonly cause?: unknown
}

const uploadError = (code: UploadErrorCode, cause?: unknown): UploadError => ({ code, cause })

export interface UploadInputFile {
  readonly filename: string
  /** Client-supplied hint — stored as `UploadedFile.mimeType`, never the validation gate. */
  readonly mimeType: string
  readonly bytes: Uint8Array
}

export interface UploadedItem {
  readonly id: string
  readonly name: string
  readonly sizeBytes: number
}

export interface RejectedItem {
  readonly name: string
  readonly reason: FileRejectionReason | "STORAGE"
}

export interface UploadBatchResult {
  readonly uploaded: UploadedItem[]
  readonly rejected: RejectedItem[]
}

/**
 * The slice of `ProjectService` the upload service needs — a **local** structural port, so
 * `modules/uploads` never imports `modules/projects` (ADR-012 cross-module boundary). The real
 * `ProjectService` satisfies it structurally; DI passes it directly. The error is read only by its
 * `code` (`"NOT_FOUND"` → 404, else infra).
 */
export interface ProjectAccessPort {
  get(userId: string, id: string): Promise<Result<{ status: ProjectStatus }, { code: string }>>
  advanceStatus(
    userId: string,
    id: string,
    to: ProjectStatus,
  ): Promise<Result<void, { code: string }>>
}

export interface UploadService {
  upload(
    userId: string,
    projectId: string,
    files: UploadInputFile[],
  ): Promise<Result<UploadBatchResult, UploadError>>
  list(userId: string, projectId: string): Promise<Result<UploadedFile[], UploadError>>
  delete(userId: string, projectId: string, fileId: string): Promise<Result<void, UploadError>>
}

export function createUploadService({
  repo,
  storage,
  projects,
  newId,
  limits,
}: {
  repo: UploadedFileRepository
  storage: StorageService
  projects: ProjectAccessPort
  newId: () => string
  limits: UploadLimits
}): UploadService {
  /** A foreign/missing project is `NOT_FOUND`; anything else from the project layer is infra. */
  const mapProjectError = (code: string): UploadError =>
    code === "NOT_FOUND"
      ? uploadError("NOT_FOUND")
      : uploadError("INTERNAL", { projectErrorCode: code })

  /** Owner-scoped project resolution shared by every method. */
  const resolveProject = async (
    userId: string,
    projectId: string,
  ): Promise<Result<{ status: ProjectStatus }, UploadError>> => {
    const res = await projects.get(userId, projectId)
    return res.ok ? res : err(mapProjectError(res.error.code))
  }

  return {
    async upload(userId, projectId, files) {
      const project = await resolveProject(userId, projectId)
      if (!project.ok) return project

      const count = validateFileCount(files.length, limits)
      if (!count.ok) return err(uploadError(count.error)) // NO_FILES | TOO_MANY_FILES

      const uploaded: UploadedItem[] = []
      const rejected: RejectedItem[] = []

      // Per file, independently, in request order — one failure never blocks the others.
      for (const file of files) {
        const verdict = validateUploadFile({ filename: file.filename, bytes: file.bytes }, limits)
        if (!verdict.ok) {
          rejected.push({ name: verdict.error.sanitizedName, reason: verdict.error.reason })
          continue
        }

        const { sanitizedName } = verdict.value
        const id = newId()
        const key = buildStorageKey({ projectId, fileId: id })

        const put = await storage.put(key, file.bytes, DXF_CONTENT_TYPE)
        if (!put.ok) {
          logger.error(
            put.error.cause ?? new Error(`upload: storage put failed (${put.error.code})`),
          )
          rejected.push({ name: sanitizedName, reason: "STORAGE" })
          continue
        }

        const created = await repo.create({
          id,
          projectId,
          storageKey: key,
          originalName: sanitizedName,
          mimeType: file.mimeType,
          sizeBytes: file.bytes.byteLength,
        })
        if (!created.ok) {
          // Compensating cleanup — best-effort. A failed delete leaves at most a rare orphan
          // object (future GC), never a dangling row.
          const cleanup = await storage.delete(key)
          if (!cleanup.ok) {
            logger.error(
              cleanup.error.cause ??
                new Error("upload: compensating delete failed (orphan object)"),
            )
          }
          logger.error(created.error.cause ?? new Error("upload: persist failed after put"))
          rejected.push({ name: sanitizedName, reason: "STORAGE" })
          continue
        }

        uploaded.push({ id, name: sanitizedName, sizeBytes: file.bytes.byteLength })
      }

      // Advance once — only from DRAFT, only if at least one file landed. Non-fatal: the files are
      // already stored, so a concurrent-transition failure is logged, not surfaced.
      if (uploaded.length > 0 && project.value.status === "DRAFT") {
        const advanced = await projects.advanceStatus(userId, projectId, "FILES_UPLOADED")
        if (!advanced.ok) {
          logger.error(
            new Error(`upload: advanceStatus failed, non-fatal (${advanced.error.code})`),
          )
        }
      }

      return ok({ uploaded, rejected })
    },

    async list(userId, projectId) {
      const project = await resolveProject(userId, projectId)
      if (!project.ok) return project

      const files = await repo.findByProject({ projectId })
      if (files.ok) return files
      logger.error(files.error.cause ?? new Error("list: findByProject failed"))
      return err(uploadError("INTERNAL", files.error.cause))
    },

    async delete(userId, projectId, fileId) {
      const project = await resolveProject(userId, projectId)
      if (!project.ok) return project

      const found = await repo.findById({ id: fileId, projectId })
      if (!found.ok) return err(uploadError("INTERNAL", found.error.cause))
      if (!found.value) return err(uploadError("NOT_FOUND"))

      // State-agnostic: a file is deletable in any status (FT-040 tolerates a mid-parse vanish).
      const removed = await repo.delete({ id: fileId, projectId })
      if (!removed.ok) return err(uploadError("INTERNAL", removed.error.cause))
      if (removed.value === 0) return err(uploadError("NOT_FOUND"))

      // Best-effort object delete — the row is already gone (authoritative).
      const objectDelete = await storage.delete(found.value.storageKey)
      if (!objectDelete.ok) {
        logger.error(
          objectDelete.error.cause ?? new Error("delete: object delete failed (best-effort)"),
        )
      }

      return ok(undefined)
    },
  }
}
