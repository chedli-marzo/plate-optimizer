import {
  ArrowLeft,
  Boxes,
  FileDown,
  LayoutGrid,
  Sparkles,
  SlidersHorizontal,
  Upload,
} from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"

import { buttonVariants } from "@/components/ui/button"
import { EmptyState } from "@/components/empty-state"
import { SectionCard } from "@/components/section-card"

import { ProjectHero } from "./_components/project-hero"

import { calculateCost, canNest, toJobSummary, toSheetLayout } from "@/modules/nesting"
import { NestControl } from "@/modules/nesting/components/nest-control"
import { FormatComparison } from "@/modules/nesting/components/format-comparison"
import { NestingJobSummary } from "@/modules/nesting/components/nesting-job-summary"
import { SheetLayout } from "@/modules/nesting/components/sheet-layout"
import { SheetLayoutViewer } from "@/modules/nesting/components/sheet-layout-viewer"
import { NestingParametersForm } from "@/modules/nesting/components/nesting-parameters-form"
import { nestingErrorPresentation } from "@/modules/nesting/map-nesting-error"
import { nestingParamsErrorPresentation } from "@/modules/nesting/map-nesting-params-error"
import { ProjectLifecycleActions } from "@/modules/projects/components/project-lifecycle-actions"
import { ProjectStatusBadge } from "@/modules/projects/components/project-status-badge"
import { RenameProjectField } from "@/modules/projects/components/rename-project-field"
import { StatusStepper } from "@/modules/projects/components/status-stepper"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import {
  canArchive,
  canDelete,
  canRestore,
  isActive,
} from "@/modules/projects/domain/project-status"
import { projectErrorPresentation } from "@/modules/projects/map-project-error"
import { projectValidators } from "@/modules/projects/validators"
import { ConfirmedPartsTable } from "@/modules/parts/components/confirmed-parts-table"
import { DetectedPartsGrid } from "@/modules/parts/components/detected-parts-grid"
import { FileReviewPanel } from "@/modules/parts/components/file-review-panel"
import { partErrorPresentation } from "@/modules/parts/map-part-error"
import { FileStatusBadge } from "@/modules/uploads/components/file-status-badge"
import { FileUpload } from "@/modules/uploads/components/file-upload"
import { UploadedFileList } from "@/modules/uploads/components/uploaded-file-list"
import { uploadErrorPresentation } from "@/modules/uploads/map-upload-error"
import { toUploadedFileView } from "@/modules/uploads/uploaded-file-view"
import { env } from "@/config/env"
import { requireUser } from "@/server/auth/session"
import { PLAN_LIMITS } from "@/modules/billing"
import {
  billingService,
  nestingParametersService,
  nestingService,
  preferencesService,
  projectService,
  uploadService,
  parseService,
} from "@/server/di"

import {
  archiveProjectAction,
  deleteProjectAction,
  renameProjectAction,
  restoreProjectAction,
} from "../actions"
import { runNestingAction } from "./nesting-actions"
import { saveNestingParametersAction } from "./nesting-parameters-actions"
import {
  confirmPartAction,
  deleteConfirmedPartAction,
  parseAction,
  updateConfirmedPartAction,
} from "./parts-actions"
import { deleteUploadedFileAction, uploadFilesAction } from "./upload-actions"

/**
 * Project overview (FT-020 · R6). Server Component: guard → validate `projectId` with the
 * shared `idParam` (a non-cuid → `notFound()`, no DB round-trip) → `projectService.get`.
 * Ownership is the R2 policy at the UI boundary: **missing or foreign** both collapse to
 * `notFound()` — non-enumerating, no 403, no existence leak. Any other error (`INTERNAL`)
 * renders a localized inline message (never the `cause`); it is **not** a 404.
 *
 * C1 is read-only (name, badge, workflow stepper, summary). The lifecycle actions + inline
 * rename land in C2.
 */
export default async function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { user } = await requireUser()
  const { projectId } = await params

  const parsed = projectValidators.idParam.safeParse({ id: projectId })
  if (!parsed.success) notFound()

  const t = await getTranslations("projects")
  const result = await projectService.get(user.id, parsed.data.id)

  if (!result.ok) {
    if (result.error.code === "NOT_FOUND") notFound()
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 py-10">
        <Link href={PROJECT_ROUTES.list} className="text-sm text-muted-foreground hover:underline">
          {t("overview.back")}
        </Link>
        <p role="alert" className="text-sm text-destructive">
          {t(projectErrorPresentation[result.error.code].key)}
        </p>
      </main>
    )
  }

  const project = result.value
  const format = await getFormatter()
  const tUploads = await getTranslations("uploads")
  const available = {
    archive: canArchive(project),
    restore: canRestore(project),
    delete: canDelete(project),
  }

  // A file-list fault is not a page 404 — the summary still renders; the section shows an inline
  // error (never the `cause`). The project itself resolved above, so this is a rare infra case.
  const filesResult = await uploadService.list(user.id, project.id)
  const files = filesResult.ok ? filesResult.value : []

  // Parts review reads (FT-040 · R6). Detected parts only for PARSED files (UPLOADED has none,
  // PARSING is mid-flight, FAILED shows its error) — a small, bounded fan-out (file count is capped
  // by env.MAX_UPLOAD_FILES). A read fault degrades one section inline, never a page 404, never `cause`.
  const parsedFiles = files.filter((file) => file.status === "PARSED")
  const tParts = await getTranslations("parts")
  const [detectedResults, confirmedResult] = await Promise.all([
    Promise.all(parsedFiles.map((file) => parseService.listDetected(user.id, file.id))),
    parseService.listConfirmed(user.id, project.id),
  ])
  const detectedByFile = new Map(parsedFiles.map((file, i) => [file.id, detectedResults[i]!]))

  // Nesting parameters: reuse the already-resolved `project.id` (no extra ownership lookup — the
  // service still owner-checks). A missing row returns the defaults; only an INTERNAL is an error.
  // FT-090: for a project with no saved row, seed the empty-form defaults from the user's saved
  // cutting preferences (kerf/spacing/margin); a saved row ignores the seed. A prefs read fault
  // silently falls back to the app defaults (never blocks the page).
  const tNesting = await getTranslations("nesting")
  const tReports = await getTranslations("reports")
  const tBilling = await getTranslations("billing")
  const prefsResult = await preferencesService.get(user.id)
  const paramsSeed = prefsResult.ok
    ? {
        kerf: prefsResult.value.defaultKerf,
        minSpacing: prefsResult.value.defaultMinSpacing,
        edgeMargin: prefsResult.value.defaultEdgeMargin,
      }
    : undefined
  const paramsResult = await nestingParametersService.getForProject(user.id, project.id, paramsSeed)

  // Latest nesting job — the aggregate (job + sheets) in one owned call (FT-070). Feeds BOTH the metrics
  // summary and the layout viewer; `null` means never nested. A fault renders an inline section error,
  // never a page 404 — the project already resolved. The Nest control is gated on nesting-readiness + an
  // active (non-archived) project; the service stays the authority.
  const latestResult = await nestingService.getLatestJob(user.id, project.id)
  const latestJob = latestResult.ok ? latestResult.value : null
  const layout = latestJob ? toSheetLayout(latestJob) : null
  const nestingDisabled = !canNest(project.status) || !isActive(project)

  // ── Hero-derived values (FT-090 redesign) ────────────────────────────────────────────────────
  const summary = latestJob ? toJobSummary(latestJob.job) : null
  const isDone = latestJob?.job.status === "DONE"
  // Cost is DERIVED from the immutable result + the project's CURRENT pricing, so saving a new price
  // updates it here with no re-nest. `null` = the active pricing mode's rate is unset ("not computed").
  const estimatedCost =
    isDone && latestJob && paramsResult.ok
      ? calculateCost(paramsResult.value, {
          sheetsRequired: latestJob.job.sheetsRequired ?? 0,
          stockWeight: latestJob.job.stockWeight ?? 0,
        })
      : null
  // Once a project has a completed nesting result, the input sections collapse by default so the page
  // opens on the results a returning user came back to inspect.
  const collapseInputs = isDone

  const heroMeta = [
    {
      label: t("overview.summary.created"),
      value: format.dateTime(project.createdAt, { dateStyle: "medium" }),
    },
    {
      label: t("overview.summary.updated"),
      value: format.dateTime(project.updatedAt, { dateStyle: "medium" }),
    },
    ...(project.archivedAt
      ? [
          {
            label: t("overview.summary.archived"),
            value: format.dateTime(project.archivedAt, { dateStyle: "medium" }),
          },
        ]
      : []),
  ]

  const dash = "—"
  const heroMetrics =
    isDone && summary
      ? [
          { label: tNesting("run.summary.sheets"), value: String(summary.sheetsRequired ?? dash) },
          {
            label: tNesting("run.summary.utilization"),
            value:
              summary.utilization != null
                ? format.number(summary.utilization, { style: "percent", maximumFractionDigits: 1 })
                : dash,
          },
          {
            label: tNesting("run.summary.weight"),
            value:
              summary.estimatedWeight != null
                ? `${format.number(summary.estimatedWeight, { maximumFractionDigits: 2 })} ${tNesting("run.units.kg")}`
                : dash,
          },
          {
            label: tNesting("run.summary.cost"),
            value:
              estimatedCost != null
                ? format.number(estimatedCost, { maximumFractionDigits: 2 })
                : tNesting("run.summary.costNotComputed"),
          },
        ]
      : undefined

  // The hero's primary action for a DONE job (rendered exactly once). FT-100: PDF reports are Pro-only,
  // so a Free user sees an upgrade link to /dashboard/billing instead of a download that would 403.
  // FT-170: ACCURATE nesting is likewise Pro-only — the plan is read once here for both entitlements.
  const plan = await billingService.getPlan(user.id)
  const canReports = PLAN_LIMITS[plan].reports
  const canAccurateNesting = PLAN_LIMITS[plan].accurateNesting
  const reportLink =
    isDone && latestJob ? (
      canReports ? (
        <a
          href={`/api/reports/${latestJob.job.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "default", size: "default" })}
        >
          <FileDown aria-hidden />
          {tReports("download")}
        </a>
      ) : (
        <Link
          href="/dashboard/billing"
          className={buttonVariants({ variant: "outline", size: "default" })}
        >
          <Sparkles aria-hidden />
          {tBilling("upgrade")}
        </Link>
      )
    ) : undefined

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 py-8 sm:px-6">
      <Link
        href={PROJECT_ROUTES.list}
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("overview.back")}
      </Link>

      <ProjectHero
        title={
          <RenameProjectField id={project.id} name={project.name} action={renameProjectAction} />
        }
        badge={<ProjectStatusBadge status={project.status} />}
        actions={
          <ProjectLifecycleActions
            id={project.id}
            available={available}
            archiveAction={archiveProjectAction}
            restoreAction={restoreProjectAction}
            deleteAction={deleteProjectAction}
          />
        }
        meta={heroMeta}
        metrics={heroMetrics}
        primary={reportLink}
      />

      <StatusStepper status={project.status} />

      {/* Configuration — collapses once the project has a completed nesting result. */}
      <SectionCard
        title={tUploads("list.title")}
        icon={Upload}
        collapsible
        defaultOpen={!collapseInputs}
      >
        <FileUpload
          projectId={project.id}
          action={uploadFilesAction}
          limits={{ maxBytes: env.MAX_UPLOAD_BYTES, maxFiles: env.MAX_UPLOAD_FILES }}
        />
        {filesResult.ok ? (
          <UploadedFileList
            files={filesResult.value.map(toUploadedFileView)}
            projectId={project.id}
            deleteAction={deleteUploadedFileAction}
          />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {tUploads(uploadErrorPresentation[filesResult.error.code].key)}
          </p>
        )}
      </SectionCard>

      <SectionCard
        title={tNesting("form.title")}
        description={tNesting("form.description")}
        icon={SlidersHorizontal}
        collapsible
        defaultOpen={!collapseInputs}
      >
        {paramsResult.ok ? (
          <NestingParametersForm
            projectId={project.id}
            defaultValues={paramsResult.value}
            action={saveNestingParametersAction}
          />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {tNesting(nestingParamsErrorPresentation[paramsResult.error.code].key)}
          </p>
        )}
      </SectionCard>

      {/* Manufacturing — parts review + confirmed parts. */}
      <SectionCard
        title={tParts("review.title")}
        description={tParts("review.description")}
        icon={Boxes}
        collapsible
        defaultOpen={!collapseInputs}
      >
        {files.length === 0 ? (
          <EmptyState
            icon={Upload}
            title={tParts("review.emptyTitle")}
            description={tParts("review.emptyDescription")}
          />
        ) : (
          files.map((file) => {
            const detected = detectedByFile.get(file.id)
            return (
              <FileReviewPanel
                key={file.id}
                projectId={project.id}
                fileId={file.id}
                fileName={file.originalName}
                status={file.status}
                parseError={file.parseError}
                statusBadge={<FileStatusBadge status={file.status} />}
                action={parseAction}
              >
                {file.status === "PARSED" ? (
                  detected?.ok ? (
                    <DetectedPartsGrid
                      parts={detected.value}
                      projectId={project.id}
                      action={confirmPartAction}
                    />
                  ) : (
                    <p role="alert" className="text-sm text-destructive">
                      {tParts(partErrorPresentation[detected?.error.code ?? "INTERNAL"].key)}
                    </p>
                  )
                ) : null}
              </FileReviewPanel>
            )
          })
        )}

        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <h3 className="text-base font-semibold">{tParts("confirmed.title")}</h3>
          {confirmedResult.ok ? (
            <ConfirmedPartsTable
              parts={confirmedResult.value}
              projectId={project.id}
              updateAction={updateConfirmedPartAction}
              deleteAction={deleteConfirmedPartAction}
            />
          ) : (
            <p role="alert" className="text-sm text-destructive">
              {tParts(partErrorPresentation[confirmedResult.error.code].key)}
            </p>
          )}
        </div>
      </SectionCard>

      {/* Results — the anchor once nested; always expanded. Also the primary "Nest" action area. */}
      <SectionCard
        title={tNesting("run.title")}
        description={tNesting("run.description")}
        icon={LayoutGrid}
      >
        <NestControl
          projectId={project.id}
          action={runNestingAction}
          disabled={nestingDisabled}
          accurateEnabled={canAccurateNesting}
        />
        {latestResult.ok ? (
          <>
            <NestingJobSummary job={summary} estimatedCost={estimatedCost} />
            {isDone && latestJob ? (
              // Pre-FT-160 jobs (snapshot v1/v2) have no `candidates` — default to [] (the component
              // renders nothing for < 2 formats anyway).
              <FormatComparison candidates={latestJob.job.snapshot.candidates ?? []} />
            ) : null}
            {isDone && layout ? (
              layout.sheets.length > 0 ? (
                <SheetLayoutViewer
                  sheets={layout.sheets.map((sheet) => ({
                    index: sheet.index,
                    label: tNesting("viewer.sheetLabel", { n: sheet.index + 1 }),
                  }))}
                  labels={{
                    zoomIn: tNesting("viewer.zoomIn"),
                    zoomOut: tNesting("viewer.zoomOut"),
                    reset: tNesting("viewer.reset"),
                    sheetTablist: tNesting("viewer.sheetTablist"),
                  }}
                  renderedSheets={layout.sheets.map((sheet) => (
                    <SheetLayout
                      key={sheet.index}
                      sheet={sheet}
                      sheetWidth={layout.sheetWidth}
                      sheetHeight={layout.sheetHeight}
                      edgeMargin={layout.edgeMargin}
                      label={tNesting("viewer.sheetLabel", { n: sheet.index + 1 })}
                    />
                  ))}
                />
              ) : (
                // DONE with zero sheets = invalid persisted data (FT-060: DONE ⇒ ≥1 sheet). Fail loud.
                <p role="alert" className="text-sm text-destructive">
                  {tNesting("viewer.invalidData")}
                </p>
              )
            ) : null}
          </>
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {tNesting(nestingErrorPresentation[latestResult.error.code].key)}
          </p>
        )}
      </SectionCard>
    </main>
  )
}
