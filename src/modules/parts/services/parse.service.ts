import "server-only"

import type { Db, DbError, FileStatus, ProjectStatus } from "@/server/db"
import type { RawGeometry } from "@/server/dxf"
import { logger } from "@/server/observability/logger"
import { err, ok, type Result } from "@/server/result"
import type { StorageError } from "@/server/storage"

import type { DxfParser } from "@/server/dxf"
import type { ParsedDrawing, ParseWarning } from "../domain/parsed-drawing"
import type {
  ConfirmedPartRepository,
  ConfirmedPartView,
} from "../repositories/confirmed-part.repository"
import type {
  DetectedPartRepository,
  DetectedPartView,
} from "../repositories/detected-part.repository"
import { validateConfirmPartFields } from "../validators"

// Re-export the repository read-models through the service — the sanctioned import for the transport
// layer (ADR-012: routes/actions depend on the service, never a repository directly).
export type { ConfirmedPartView } from "../repositories/confirmed-part.repository"
export type { DetectedPartView } from "../repositories/detected-part.repository"

/**
 * Parse service (FT-040 · R4) — the **workflow owner** and the only code that writes part rows
 * (through the repositories). Composes the pure pieces (R2 `DxfParser`, R3 `detectParts`) with I/O,
 * ownership, the status machine, and the atomic persist. Contains **no geometry logic**.
 *
 * **Ownership is transitive through the project** (the `UploadService` pattern): every method resolves
 * the parent project through `projects` (a `ProjectAccessPort`) — missing/foreign collapses uniformly
 * to `NOT_FOUND`. `modules/parts` never imports `modules/uploads`/`modules/projects`; it reaches their
 * tables only through the injected structural ports below (DI satisfies them).
 *
 * A factory injecting ports + fakes, so it is framework-independent and unit-tested without
 * `@/server/di`. Every `DbError`/`ParseError`/`StorageError` is mapped to `PartError` immediately.
 */

export type PartErrorCode =
  "NOT_FOUND" | "ALREADY_PARSING" | "PARSE_FAILED" | "TOO_COMPLEX" | "INVALID_FIELDS" | "INTERNAL"

export interface PartError {
  readonly code: PartErrorCode
  /** Original cause for server-side logging only — never sent to a client. */
  readonly cause?: unknown
}

const partError = (code: PartErrorCode, cause?: unknown): PartError => ({ code, cause })

/** Parse result surfaced to the transport: the persisted rows (with ids) + the transient warnings. */
export interface ParseResult {
  readonly detected: DetectedPartView[]
  readonly warnings: ParseWarning[]
}

/** A tx-joining status writer (curried on `Db` at the DI call site) — uploads owns the SQL. */
export type FileStatusWriter = (input: {
  id: string
  projectId: string
  status: FileStatus
  parseError?: string | null
}) => Promise<Result<number, DbError>>

/**
 * The slice of the uploaded-file repository `parse` needs, as a **local** structural port so
 * `modules/parts` never imports `modules/uploads`. The real bound repo satisfies it structurally.
 */
export interface FileParsePort {
  findByIdUnscoped(input: {
    id: string
  }): Promise<
    Result<
      { id: string; projectId: string; storageKey: string; status: FileStatus } | null,
      DbError
    >
  >
  acquireParseLock(input: { id: string; projectId: string }): Promise<Result<number, DbError>>
  setStatus: FileStatusWriter
}

/** The read slice of `StorageService` (bytes in memory for the whole-file parse). */
export interface StorageReader {
  get(key: string): Promise<Result<Uint8Array, StorageError>>
}

/** The ownership + status-advance slice of `ProjectService` (identical to the uploads port shape). */
export interface ProjectAccessPort {
  get(userId: string, id: string): Promise<Result<{ status: ProjectStatus }, { code: string }>>
  advanceStatus(
    userId: string,
    id: string,
    to: ProjectStatus,
  ): Promise<Result<void, { code: string }>>
}

export interface ParseService {
  parse(userId: string, fileId: string): Promise<Result<ParseResult, PartError>>
  confirmPart(
    userId: string,
    projectId: string,
    detectedPartId: string,
    fields: unknown,
  ): Promise<Result<ConfirmedPartView, PartError>>
  updateConfirmedPart(
    userId: string,
    projectId: string,
    id: string,
    fields: unknown,
  ): Promise<Result<void, PartError>>
  deleteConfirmedPart(
    userId: string,
    projectId: string,
    id: string,
  ): Promise<Result<void, PartError>>
  listDetected(userId: string, fileId: string): Promise<Result<DetectedPartView[], PartError>>
  listConfirmed(userId: string, projectId: string): Promise<Result<ConfirmedPartView[], PartError>>
}

export function createParseService({
  files,
  storage,
  detected,
  confirmed,
  projects,
  dxfParser,
  detect,
  bindDetected,
  bindFileStatus,
  withTransaction,
}: {
  files: FileParsePort
  storage: StorageReader
  detected: DetectedPartRepository
  confirmed: ConfirmedPartRepository
  projects: ProjectAccessPort
  dxfParser: DxfParser
  /** `detectParts` pre-configured with `circleSegments` at the DI call site (pure). */
  detect: (geometry: RawGeometry) => ParsedDrawing
  bindDetected: (db: Db) => DetectedPartRepository
  bindFileStatus: (db: Db) => FileStatusWriter
  withTransaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T>
}): ParseService {
  /** A foreign/missing project is `NOT_FOUND`; anything else from the project layer is infra. */
  const mapProjectError = (code: string): PartError =>
    code === "NOT_FOUND"
      ? partError("NOT_FOUND")
      : partError("INTERNAL", { projectErrorCode: code })

  const resolveOwned = async (
    userId: string,
    projectId: string,
  ): Promise<Result<{ status: ProjectStatus }, PartError>> => {
    const res = await projects.get(userId, projectId)
    return res.ok ? res : err(mapProjectError(res.error.code))
  }

  /** Best-effort transition to FAILED + a user-safe `parseError` token; logs (never throws). */
  const markFailed = async (
    file: { id: string; projectId: string },
    token: "UNREADABLE" | "TOO_COMPLEX" | "PARSER_ERROR",
  ): Promise<void> => {
    const res = await files.setStatus({
      id: file.id,
      projectId: file.projectId,
      status: "FAILED",
      parseError: token,
    })
    if (!res.ok) {
      logger.error(res.error.cause ?? new Error("parse: FAILED status write failed"))
    }
  }

  return {
    async parse(userId, fileId) {
      // 1. Resolve the file (unscoped) then owner-check its project — both failures → NOT_FOUND.
      const found = await files.findByIdUnscoped({ id: fileId })
      if (!found.ok) return err(partError("INTERNAL", found.error.cause))
      if (!found.value) return err(partError("NOT_FOUND"))
      const file = found.value

      const owned = await resolveOwned(userId, file.projectId)
      if (!owned.ok) return owned

      // 2. Fast-path contention — reject before any write.
      if (file.status === "PARSING") return err(partError("ALREADY_PARSING"))

      // 3. Acquire the lock (compare-and-set → PARSING). 0 rows = lost the race / already PARSING.
      const lock = await files.acquireParseLock({ id: file.id, projectId: file.projectId })
      if (!lock.ok) return err(partError("INTERNAL", lock.error.cause))
      if (lock.value === 0) return err(partError("ALREADY_PARSING"))

      // 4. Read the bytes. A missing object (row exists, object gone) is a data fault → PARSE_FAILED
      //    (FAILED + UNREADABLE token, logged). Other storage errors are infra → INTERNAL; the file is
      //    left PARSING (the documented stuck-lock deferral — no lock TTL in the sync MVP).
      const bytes = await storage.get(file.storageKey)
      if (!bytes.ok) {
        if (bytes.error.code === "NOT_FOUND") {
          logger.error(bytes.error.cause ?? new Error(`parse: object missing for file ${file.id}`))
          await markFailed(file, "UNREADABLE")
          return err(partError("PARSE_FAILED", bytes.error.cause))
        }
        logger.error(
          bytes.error.cause ?? new Error(`parse: storage read failed (${bytes.error.code})`),
        )
        return err(partError("INTERNAL", bytes.error.cause))
      }

      // 5. Parse (pure). UNREADABLE/PARSER_ERROR → PARSE_FAILED; TOO_COMPLEX → TOO_COMPLEX. FAILED + token.
      const parsed = dxfParser.parse(bytes.value)
      if (!parsed.ok) {
        await markFailed(file, parsed.error.code)
        return err(
          partError(
            parsed.error.code === "TOO_COMPLEX" ? "TOO_COMPLEX" : "PARSE_FAILED",
            parsed.error.cause,
          ),
        )
      }

      // 6. Detect (pure, total). Zero parts is a success.
      const drawing = detect(parsed.value)

      // 7. Persist atomically: replace the detected set + flip status PARSED, or roll back entirely.
      try {
        await withTransaction(async (tx) => {
          const tp = bindDetected(tx)
          const del = await tp.deleteByFile({ uploadedFileId: file.id })
          if (!del.ok) throw del.error
          const ins = await tp.createMany({ uploadedFileId: file.id, parts: drawing.parts })
          if (!ins.ok) throw ins.error
          const st = await bindFileStatus(tx)({
            id: file.id,
            projectId: file.projectId,
            status: "PARSED",
            parseError: null,
          })
          if (!st.ok) throw st.error
        })
      } catch (cause) {
        logger.error(
          (cause as DbError | undefined)?.cause ?? new Error("parse: persist transaction failed"),
        )
        return err(partError("INTERNAL", cause))
      }

      // 8. Re-read the persisted views (ids the review UI confirms by) in the locked order.
      const views = await detected.listByFile({ uploadedFileId: file.id })
      if (!views.ok) return err(partError("INTERNAL", views.error.cause))
      return ok({ detected: views.value, warnings: drawing.warnings })
    },

    async confirmPart(userId, projectId, detectedPartId, fields) {
      const owned = await resolveOwned(userId, projectId)
      if (!owned.ok) return owned

      const validated = validateConfirmPartFields(fields)
      if (!validated.ok) return err(partError("INVALID_FIELDS"))

      const src = await detected.findByIdInProject({ id: detectedPartId, projectId })
      if (!src.ok) return err(partError("INTERNAL", src.error.cause))
      if (!src.value) return err(partError("NOT_FOUND"))

      // First-confirm detection must read the count BEFORE creating.
      const count = await confirmed.countByProject({ projectId })
      if (!count.ok) return err(partError("INTERNAL", count.error.cause))

      const created = await confirmed.create({
        projectId,
        originDetectedHandle: src.value.sourceEntityHandle,
        polygon: src.value.polygon, // geometry copied server-side from the stored DetectedPart
        boundingBox: src.value.boundingBox,
        ...validated.value,
      })
      if (!created.ok) return err(partError("INTERNAL", created.error.cause))

      // First confirm advances the project — best-effort and retryable (non-fatal; the part is saved).
      if (count.value === 0 && owned.value.status === "FILES_UPLOADED") {
        const advanced = await projects.advanceStatus(userId, projectId, "PARTS_READY")
        if (!advanced.ok) {
          logger.error(new Error(`confirm: advanceStatus non-fatal (${advanced.error.code})`))
        }
      }

      return ok(created.value)
    },

    async updateConfirmedPart(userId, projectId, id, fields) {
      const owned = await resolveOwned(userId, projectId)
      if (!owned.ok) return owned

      const validated = validateConfirmPartFields(fields)
      if (!validated.ok) return err(partError("INVALID_FIELDS"))

      const res = await confirmed.update({ id, projectId, data: validated.value })
      if (!res.ok) return err(partError("INTERNAL", res.error.cause))
      if (res.value === 0) return err(partError("NOT_FOUND"))
      return ok(undefined)
    },

    async deleteConfirmedPart(userId, projectId, id) {
      const owned = await resolveOwned(userId, projectId)
      if (!owned.ok) return owned

      const res = await confirmed.delete({ id, projectId })
      if (!res.ok) return err(partError("INTERNAL", res.error.cause))
      if (res.value === 0) return err(partError("NOT_FOUND"))
      return ok(undefined)
    },

    async listDetected(userId, fileId) {
      const found = await files.findByIdUnscoped({ id: fileId })
      if (!found.ok) return err(partError("INTERNAL", found.error.cause))
      if (!found.value) return err(partError("NOT_FOUND"))

      const owned = await resolveOwned(userId, found.value.projectId)
      if (!owned.ok) return owned

      const rows = await detected.listByFile({ uploadedFileId: fileId })
      if (!rows.ok) return err(partError("INTERNAL", rows.error.cause))
      return ok(rows.value)
    },

    async listConfirmed(userId, projectId) {
      const owned = await resolveOwned(userId, projectId)
      if (!owned.ok) return owned

      const rows = await confirmed.listByProject({ projectId })
      if (!rows.ok) return err(partError("INTERNAL", rows.error.cause))
      return ok(rows.value)
    },
  }
}
