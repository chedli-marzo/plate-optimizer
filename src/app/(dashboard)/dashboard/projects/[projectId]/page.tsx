import { FileDown } from "lucide-react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"

import { buttonVariants } from "@/components/ui/button"

import { canNest, toJobSummary, toSheetLayout } from "@/modules/nesting"
import { NestControl } from "@/modules/nesting/components/nest-control"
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
import { statusPresentation } from "@/modules/projects/status-presentation"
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
import {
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

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 p-4 py-10">
      <div className="flex flex-col gap-4">
        <Link href={PROJECT_ROUTES.list} className="text-sm text-muted-foreground hover:underline">
          {t("overview.back")}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RenameProjectField id={project.id} name={project.name} action={renameProjectAction} />
          <div className="flex items-center gap-3">
            <ProjectStatusBadge status={project.status} />
            <ProjectLifecycleActions
              id={project.id}
              available={available}
              archiveAction={archiveProjectAction}
              restoreAction={restoreProjectAction}
              deleteAction={deleteProjectAction}
            />
          </div>
        </div>
      </div>
      <StatusStepper status={project.status} />

      <dl className="grid gap-4 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <dt className="text-xs font-medium text-muted-foreground">
            {t("overview.summary.status")}
          </dt>
          <dd className="text-sm">{t(statusPresentation[project.status].labelKey)}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-xs font-medium text-muted-foreground">
            {t("overview.summary.created")}
          </dt>
          <dd className="text-sm">{format.dateTime(project.createdAt, { dateStyle: "medium" })}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-xs font-medium text-muted-foreground">
            {t("overview.summary.updated")}
          </dt>
          <dd className="text-sm">{format.dateTime(project.updatedAt, { dateStyle: "medium" })}</dd>
        </div>
        {project.archivedAt && (
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {t("overview.summary.archived")}
            </dt>
            <dd className="text-sm">
              {format.dateTime(project.archivedAt, { dateStyle: "medium" })}
            </dd>
          </div>
        )}
      </dl>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{tUploads("list.title")}</h2>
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
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{tNesting("form.title")}</h2>
          <p className="text-sm text-muted-foreground">{tNesting("form.description")}</p>
        </div>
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
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{tParts("review.title")}</h2>
          <p className="text-sm text-muted-foreground">{tParts("review.description")}</p>
        </div>

        {files.map((file) => {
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
        })}

        <div className="flex flex-col gap-3">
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
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{tNesting("run.title")}</h2>
          <p className="text-sm text-muted-foreground">{tNesting("run.description")}</p>
        </div>
        <NestControl projectId={project.id} action={runNestingAction} disabled={nestingDisabled} />
        {latestResult.ok ? (
          <>
            <NestingJobSummary job={latestJob ? toJobSummary(latestJob.job) : null} />
            {latestJob?.job.status === "DONE" ? (
              <a
                href={`/api/reports/${latestJob.job.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <FileDown aria-hidden />
                {tReports("download")}
              </a>
            ) : null}
            {latestJob?.job.status === "DONE" && layout ? (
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
      </section>
    </main>
  )
}
