import "server-only"

import type { ProjectStatus } from "@/server/db"
import { logger } from "@/server/observability/logger"
import { err, ok, type Result } from "@/server/result"

import type { ReportLabels } from "./report-labels"
import {
  toReportModel,
  type ReportModel,
  type ReportPricing,
  type ReportSource,
} from "./report-model"

/**
 * Report service (FT-080 · R2) — the workflow owner for on-demand PDF generation. It owns the job (via a
 * structural {@link NestingJobPort}), rejects a non-`DONE` job, reads the project name (via a
 * {@link ProjectAccessPort}), builds the {@link ReportModel}, and renders it. Its only write is the
 * post-render `NESTED → REPORT_READY` status advance (non-fatal — the PDF is the product).
 *
 * The PDF engine is injected as {@link render} (the R1 `renderReportPdf`), so the service **never imports
 * `@react-pdf/renderer`** — swapping the engine changes only the DI wiring. Reaches other modules solely
 * through the injected ports (ADR-012); `Result`, never throws across its boundary. Framework-independent
 * + unit-tested without `@/server/di` (fakes for the ports + a fake renderer).
 */

export type ReportErrorCode = "NOT_FOUND" | "NOT_READY" | "UPGRADE_REQUIRED" | "INTERNAL"
export interface ReportError {
  readonly code: ReportErrorCode
  /** Server-side logging only — never sent to a client. */
  readonly cause?: unknown
}
const reportError = (code: ReportErrorCode, cause?: unknown): ReportError => ({ code, cause })

export interface GeneratedReport {
  readonly body: Buffer
  readonly filename: string
}

/** The owned nesting-job read (satisfied by `NestingService.getJob`; a `NestingResult` is a `ReportSource`). */
export interface NestingJobPort {
  getJob(userId: string, jobId: string): Promise<Result<ReportSource, { code: string }>>
}
/**
 * The owned project read for the report header + filename, plus the status advance that lights up the
 * final workflow step once a report exists (satisfied by `ProjectService`).
 */
export interface ProjectAccessPort {
  get(
    userId: string,
    id: string,
  ): Promise<Result<{ name: string; status: string }, { code: string }>>
  advanceStatus(
    userId: string,
    id: string,
    to: ProjectStatus,
  ): Promise<Result<void, { code: string }>>
}

/**
 * The project's CURRENT pricing (satisfied by `NestingParametersService.getForProject`, whose
 * `NestingParametersValues` is a superset of {@link ReportPricing}). Injected so the report's cost
 * reflects the latest saved price — derived, never read from the immutable job. Always resolves (app
 * defaults when unsaved); `modules/reports` never imports `modules/nesting` (ADR-012).
 */
export interface ReportPricingPort {
  getForProject(userId: string, projectId: string): Promise<Result<ReportPricing, { code: string }>>
}

/**
 * The plan entitlement for PDF reports (FT-100 — reports are Pro-only). Injected at DI (billing
 * `UsageLimitService` satisfies it); `modules/reports` never imports `modules/billing`. Optional so unit
 * tests build the service without it (absence = reports allowed, the pre-FT-100 behavior).
 */
export interface ReportEntitlementPort {
  canGenerateReports(userId: string): Promise<boolean>
}

export interface ReportService {
  generate(
    userId: string,
    jobId: string,
    labels: ReportLabels,
  ): Promise<Result<GeneratedReport, ReportError>>
}

/** A foreign/missing job is `NOT_FOUND`; anything else from the job/project layer is infra. */
const mapUpstream = (code: string): ReportError =>
  code === "NOT_FOUND" ? reportError("NOT_FOUND") : reportError("INTERNAL", { upstream: code })

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "report"

export function createReportService({
  jobs,
  projects,
  parameters,
  render,
  entitlements,
}: {
  jobs: NestingJobPort
  projects: ProjectAccessPort
  /** The project's current pricing — makes the report's cost reflect the latest saved price. */
  parameters: ReportPricingPort
  /** The R1 engine boundary (`renderReportPdf`) — injected so the service never imports the PDF engine. */
  render: (model: ReportModel, labels: ReportLabels) => Promise<Buffer>
  /** FT-100 — the Pro-only entitlement for reports. Optional; absence = allowed (pre-FT-100 behavior). */
  entitlements?: ReportEntitlementPort
}): ReportService {
  return {
    async generate(userId, jobId, labels) {
      // FT-100 — reports are a Pro feature. A Free user is refused before any job/project read.
      if (entitlements && !(await entitlements.canGenerateReports(userId))) {
        return err(reportError("UPGRADE_REQUIRED"))
      }

      const jobRes = await jobs.getJob(userId, jobId)
      if (!jobRes.ok) return err(mapUpstream(jobRes.error.code))
      const source = jobRes.value

      // Only a completed run is reportable — a FAILED/other job has no sheets/metrics.
      if (source.job.status !== "DONE") return err(reportError("NOT_READY"))

      const projectRes = await projects.get(userId, source.job.projectId)
      if (!projectRes.ok) return err(mapUpstream(projectRes.error.code))

      // Current pricing (not the as-nested snapshot) → cost reflects the latest saved price.
      const pricingRes = await parameters.getForProject(userId, source.job.projectId)
      if (!pricingRes.ok) return err(mapUpstream(pricingRes.error.code))

      const model = toReportModel(source, projectRes.value, pricingRes.value)
      try {
        const body = await render(model, labels)

        // The report now exists → close the workflow. Post-render and non-fatal: the PDF is the
        // product, and a re-download from REPORT_READY is a no-op (guarded, not a transition).
        if (projectRes.value.status === "NESTED") {
          const advanced = await projects.advanceStatus(
            userId,
            source.job.projectId,
            "REPORT_READY",
          )
          if (!advanced.ok) {
            logger.error(new Error(`report: advanceStatus non-fatal (${advanced.error.code})`))
          }
        }

        return ok({
          body,
          filename: `report-${slug(projectRes.value.name)}-${jobId.slice(0, 8)}.pdf`,
        })
      } catch (cause) {
        return err(reportError("INTERNAL", cause))
      }
    },
  }
}
