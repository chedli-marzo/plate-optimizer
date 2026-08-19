import "server-only"

import type { BoundingBox, Polygon } from "@/shared/utils/geometry"

import type { Db, DbError, ProjectStatus } from "@/server/db"
import { logger } from "@/server/observability/logger"
import { err, ok, type Result } from "@/server/result"

import {
  ALGORITHM_VERSION,
  SNAPSHOT_ORDERING,
  SNAPSHOT_VERSION,
} from "../constants/nesting-algorithm"
import type { NestingParametersValues } from "../constants/default-nesting-parameters"
import type {
  NestingInput,
  NestingInputPart,
  NestingStrategy,
  Placement,
} from "../domain/nesting-plan"
import type { RunSnapshot, SnapshotPart } from "../domain/run-snapshot"
import { computeMetrics } from "../metrics/compute-metrics"
import type {
  CompletedNestingSummary,
  NestingJobRepository,
  NestingJobView,
} from "../repositories/nesting-job.repository"
import type { SheetRepository, SheetView } from "../repositories/sheet.repository"

// Re-export the repository read-models through the service — the sanctioned import for the transport
// layer (ADR-012: routes/actions depend on the service, never a repository directly).
export type {
  CompletedNestingSummary,
  NestingJobView,
} from "../repositories/nesting-job.repository"
export type { SheetView } from "../repositories/sheet.repository"

/**
 * Nesting service (FT-060 · R3) — the **workflow owner** and the only code that writes `NestingJob` /
 * `Sheet` rows (through the repositories). Composes the pure core (R2 `strategy.pack` + `computeMetrics`)
 * with I/O, ownership, the work cap, the atomic persist, and the status advance. Contains **no geometry
 * and no area math** — it assembles the input and persists the output.
 *
 * **Ownership is transitive through the project** (the `ParseService` pattern): every method resolves
 * the project through `projects` (a {@link ProjectAccessPort}); missing/foreign collapses uniformly to
 * `NOT_FOUND`. `modules/nesting` never imports `modules/parts`/`modules/projects`; it reaches their
 * tables only through the injected structural ports below (DI satisfies them). `NestingParameters` is a
 * sibling within `modules/nesting`, so its service is reused directly.
 *
 * A factory injecting ports + fakes, so it is framework-independent and unit-tested without
 * `@/server/di`. `now` is injected (never read inside) so tests stay deterministic.
 */

export type NestingErrorCode =
  "NOT_FOUND" | "NOT_READY" | "PART_TOO_LARGE" | "TOO_COMPLEX" | "QUOTA_EXCEEDED" | "INTERNAL"

export interface NestingError {
  readonly code: NestingErrorCode
  /** Original cause for server-side logging only — never sent to a client. */
  readonly cause?: unknown
}

const nestingError = (code: NestingErrorCode, cause?: unknown): NestingError => ({ code, cause })

/** The aggregate a run/poll returns (parent's "NestingResult is the aggregate, not a table"). */
export interface NestingResult {
  readonly job: NestingJobView
  readonly sheets: readonly SheetView[]
}

// ─── Structural ports (no cross-module import; the real bound repos/services satisfy them) ───

/** The slice of a confirmed part the engine nests (`ConfirmedPartView` satisfies it; `id` = `partId`). */
export interface ConfirmedPartRow {
  readonly id: string
  readonly polygon: Polygon
  readonly boundingBox: BoundingBox
  readonly quantity: number
  readonly rotation: number
}

export interface ConfirmedPartsPort {
  listByProject(input: { projectId: string }): Promise<Result<readonly ConfirmedPartRow[], DbError>>
}

/** The read slice of the sibling `NestingParametersService` — always resolves (defaults when unsaved). */
export interface NestingParametersReadPort {
  getForProject(
    userId: string,
    projectId: string,
  ): Promise<Result<NestingParametersValues, { code: string }>>
}

/** The ownership + status-advance slice of `ProjectService` (identical to the parts port shape). */
export interface ProjectAccessPort {
  get(userId: string, id: string): Promise<Result<{ status: ProjectStatus }, { code: string }>>
  advanceStatus(
    userId: string,
    id: string,
    to: ProjectStatus,
  ): Promise<Result<void, { code: string }>>
}

/**
 * The plan-quota check for starting a nesting run (FT-100). Injected at DI (billing `UsageLimitService`
 * satisfies it); `modules/nesting` never imports `modules/billing`. Optional so unit tests build the
 * service without it (absence = no monthly cap).
 */
export interface RunQuotaPort {
  checkRunQuota(userId: string, currentMonthCount: number): Promise<Result<void, "QUOTA_EXCEEDED">>
}

/** Start of the current calendar month in UTC — the window for the monthly run count. */
const startOfMonthUtc = (d: Date): Date =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))

export interface NestingService {
  run(userId: string, projectId: string): Promise<Result<NestingResult, NestingError>>
  getJob(userId: string, jobId: string): Promise<Result<NestingResult, NestingError>>
  listJobs(userId: string, projectId: string): Promise<Result<NestingJobView[], NestingError>>
  /**
   * The latest job for an owned project as the full aggregate (job + sheets), or `null` when the project
   * has never nested (not an error). Feeds FT-070's summary + layout viewer in one owned call. Named to
   * parallel {@link getJob} — the domain concept is _job_ (avoids reading as a `Result<T,E>`).
   */
  getLatestJob(
    userId: string,
    projectId: string,
  ): Promise<Result<NestingResult | null, NestingError>>
  /**
   * Every completed nesting the user can report on — the latest DONE job per owned project, newest first.
   * Feeds the Reports index. Ownership is enforced in the query (`project.userId`); an empty list is a
   * valid result (the user has nested nothing yet), never an error.
   */
  listCompletedForUser(userId: string): Promise<Result<CompletedNestingSummary[], NestingError>>
}

const EPS = 1e-6

export function createNestingService({
  jobs,
  bindJobs,
  sheets,
  bindSheets,
  parts,
  parameters,
  projects,
  strategy,
  now,
  maxParts,
  withTransaction,
  usageLimits,
}: {
  jobs: NestingJobRepository
  bindJobs: (db: Db) => NestingJobRepository
  sheets: SheetRepository
  bindSheets: (db: Db) => SheetRepository
  parts: ConfirmedPartsPort
  parameters: NestingParametersReadPort
  projects: ProjectAccessPort
  strategy: NestingStrategy
  /** Live clock at the DI call site — stamps `RunSnapshot.generatedAt` (not part of the deterministic plan). */
  now: () => Date
  /** The env part-count cap — expanded placements (`Σ quantity`) over this ⇒ `TOO_COMPLEX`. */
  maxParts: number
  withTransaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T>
  /** FT-100 — the monthly-run plan quota (Free = 10). Optional; absence = no cap (unit tests). */
  usageLimits?: RunQuotaPort
}): NestingService {
  /** A foreign/missing project is `NOT_FOUND`; anything else from the project layer is infra. */
  const mapProjectError = (code: string): NestingError =>
    code === "NOT_FOUND"
      ? nestingError("NOT_FOUND")
      : nestingError("INTERNAL", { projectErrorCode: code })

  /**
   * Does a part fit an EMPTY usable sheet in some allowed orientation? Mirrors the R2 packer's footprint
   * convention exactly (bbox inflated by `gap` on both axes; a 90° swap when `rotationMode ≠ NONE`), so
   * the pre-check and the packer's precondition never disagree.
   */
  const fitsUsableSheet = (
    box: BoundingBox,
    gap: number,
    usableW: number,
    usableH: number,
    allowSwap: boolean,
  ): boolean => {
    const w = box.maxX - box.minX
    const h = box.maxY - box.minY
    const fits = (fw: number, fh: number): boolean =>
      fw + gap <= usableW + EPS && fh + gap <= usableH + EPS
    return fits(w, h) || (allowSwap && fits(h, w))
  }

  /** Compose the aggregate for a persisted job (re-reads its sheets in `index` order). */
  const loadResult = async (job: NestingJobView): Promise<Result<NestingResult, NestingError>> => {
    const rows = await sheets.listByJob({ nestingJobId: job.id })
    if (!rows.ok) return err(nestingError("INTERNAL", rows.error.cause))
    return ok({ job, sheets: rows.value })
  }

  return {
    async run(userId, projectId) {
      // 1. Own the project (foreign/missing → NOT_FOUND); keep status for the advance decision.
      const owned = await projects.get(userId, projectId)
      if (!owned.ok) return err(mapProjectError(owned.error.code))

      // 1b. FT-100 — monthly run quota (Free = 10 runs / calendar month). Counted before any work so an
      //     over-quota run fails fast without touching parts/params. Skipped when no quota is wired.
      if (usageLimits) {
        const since = startOfMonthUtc(now())
        const counted = await jobs.countByUserSince({ userId, since })
        if (!counted.ok) return err(nestingError("INTERNAL", counted.error.cause))
        const allowed = await usageLimits.checkRunQuota(userId, counted.value)
        if (!allowed.ok) return err(nestingError("QUOTA_EXCEEDED"))
      }

      // 2. Nesting-ready gate: ≥ 1 confirmed part (robust across PARTS_READY and a re-nest on NESTED).
      const partsRes = await parts.listByProject({ projectId })
      if (!partsRes.ok) return err(nestingError("INTERNAL", partsRes.error.cause))
      const confirmed = partsRes.value
      if (confirmed.length === 0) return err(nestingError("NOT_READY"))

      // 3. Bound the work — expanded placements over the cap → TOO_COMPLEX, before any packing.
      const totalPlacements = confirmed.reduce((sum, part) => sum + part.quantity, 0)
      if (totalPlacements > maxParts) return err(nestingError("TOO_COMPLEX"))

      // 4. Parameters (always resolve — defaults when unsaved); derive the usable sheet once.
      const paramsRes = await parameters.getForProject(userId, projectId)
      if (!paramsRes.ok) return err(mapProjectError(paramsRes.error.code))
      const params = paramsRes.value
      const usableW = params.sheetWidth - 2 * params.edgeMargin
      const usableH = params.sheetHeight - 2 * params.edgeMargin
      const gap = Math.max(0, params.kerf) + Math.max(0, params.minSpacing)
      const allowSwap = params.rotationMode !== "NONE"

      // 5. Assemble the snapshot (geometry ONCE per part) + the pure strategy input.
      const snapshotParts: SnapshotPart[] = confirmed.map((part) => ({
        partId: part.id,
        polygon: part.polygon,
        boundingBox: part.boundingBox,
        quantity: part.quantity,
        rotation: part.rotation,
      }))
      const inputParts: NestingInputPart[] = confirmed.map((part) => ({
        partId: part.id,
        boundingBox: part.boundingBox,
        polygon: part.polygon,
        quantity: part.quantity,
      }))
      const snapshot: RunSnapshot = {
        version: SNAPSHOT_VERSION,
        algorithmVersion: ALGORITHM_VERSION,
        strategy: "FAST",
        generatedAt: now().toISOString(),
        parameters: params,
        ordering: SNAPSHOT_ORDERING,
        parts: snapshotParts,
      }

      // 6. PART_TOO_LARGE — a part that fits no empty usable sheet fails the run: persist a FAILED job
      //    (audit; no sheets, metrics null) and return the error. The ONLY error that records a job.
      const tooLarge = confirmed.find(
        (part) => !fitsUsableSheet(part.boundingBox, gap, usableW, usableH, allowSwap),
      )
      if (tooLarge) {
        const failed = await jobs.create({
          projectId,
          createdByUserId: userId,
          mode: "FAST",
          status: "FAILED",
          snapshot,
          utilization: null,
          wastePercent: null,
          sheetsRequired: null,
          estimatedWeight: null,
          stockWeight: null,
          error: "PART_TOO_LARGE",
        })
        if (!failed.ok) return err(nestingError("INTERNAL", failed.error.cause))
        return err(nestingError("PART_TOO_LARGE"))
      }

      // 7. Pack + measure (pure). `input.sheet` is the usable rect; the packer offsets placements back.
      const input: NestingInput = {
        parts: inputParts,
        parameters: params,
        sheet: { width: usableW, height: usableH },
        algorithmVersion: ALGORITHM_VERSION,
      }
      const plan = strategy.pack(input)
      const metrics = computeMetrics({ plan, parts: inputParts, parameters: params })

      const sheetRows = plan.sheets.map((sheet) => ({
        index: sheet.index,
        placements: sheet.placements as readonly Placement[],
        utilization: metrics.perSheetUtilization[sheet.index] ?? 0,
      }))

      // 8. Persist atomically: the DONE job + its sheets, or roll back entirely.
      let job: NestingJobView
      try {
        job = await withTransaction(async (tx) => {
          const created = await bindJobs(tx).create({
            projectId,
            createdByUserId: userId,
            mode: "FAST",
            status: "DONE",
            snapshot,
            utilization: metrics.utilization,
            wastePercent: metrics.wastePercent,
            sheetsRequired: metrics.sheetsRequired,
            estimatedWeight: metrics.estimatedWeight,
            stockWeight: metrics.stockWeight,
            error: null,
          })
          if (!created.ok) throw created.error
          if (sheetRows.length > 0) {
            const inserted = await bindSheets(tx).createMany({
              nestingJobId: created.value.id,
              sheets: sheetRows,
            })
            if (!inserted.ok) throw inserted.error
          }
          return created.value
        })
      } catch (cause) {
        logger.error(
          (cause as DbError | undefined)?.cause ?? new Error("nesting: persist transaction failed"),
        )
        return err(nestingError("INTERNAL", cause))
      }

      // 9. Advance the status once (post-commit, non-fatal — the job is the committed product).
      if (owned.value.status === "PARTS_READY") {
        const advanced = await projects.advanceStatus(userId, projectId, "NESTED")
        if (!advanced.ok) {
          logger.error(new Error(`nesting: advanceStatus non-fatal (${advanced.error.code})`))
        }
      }

      // 10. Return the aggregate (re-read the persisted sheets with their ids).
      return loadResult(job)
    },

    async getJob(userId, jobId) {
      const found = await jobs.findById({ id: jobId })
      if (!found.ok) return err(nestingError("INTERNAL", found.error.cause))
      if (!found.value) return err(nestingError("NOT_FOUND"))

      // Owner-check the job's project — a foreign job is NOT_FOUND (non-enumerating).
      const owned = await projects.get(userId, found.value.projectId)
      if (!owned.ok) return err(mapProjectError(owned.error.code))

      return loadResult(found.value)
    },

    async listJobs(userId, projectId) {
      const owned = await projects.get(userId, projectId)
      if (!owned.ok) return err(mapProjectError(owned.error.code))

      const rows = await jobs.listByProject({ projectId })
      if (!rows.ok) return err(nestingError("INTERNAL", rows.error.cause))
      return ok(rows.value)
    },

    async getLatestJob(userId, projectId) {
      const owned = await projects.get(userId, projectId)
      if (!owned.ok) return err(mapProjectError(owned.error.code))

      const rows = await jobs.listByProject({ projectId }) // newest-first (repo contract)
      if (!rows.ok) return err(nestingError("INTERNAL", rows.error.cause))

      const latest = rows.value[0]
      if (!latest) return ok(null) // never nested — the page renders the empty state
      return loadResult(latest)
    },

    async listCompletedForUser(userId) {
      // Ownership is in the query (`project.userId`), so no per-project owner check here.
      const rows = await jobs.listLatestDoneByUser({ userId })
      if (!rows.ok) return err(nestingError("INTERNAL", rows.error.cause))
      return ok(rows.value)
    },
  }
}
