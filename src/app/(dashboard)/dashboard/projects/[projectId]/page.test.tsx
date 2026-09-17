// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

import type { ServerSession } from "@/server/auth/session"
import { requireUser } from "@/server/auth/session"
import {
  billingService,
  nestingParametersService,
  nestingService,
  parseService,
  preferencesService,
  projectService,
  uploadService,
} from "@/server/di"
import { notFound } from "next/navigation"
import { err, ok } from "@/server/result"
import type { Project, UploadedFile } from "@/server/db"
import type { ConfirmedPartView, DetectedPartView } from "@/modules/parts/services/parse.service"

/**
 * FT-020 · R6 · C1 + FT-040 · R6 · C4. The load-bearing control-flow branches of the overview page:
 * ownership/absence collapses to `notFound()` (non-cuid, foreign, missing — all identical), a real
 * backend failure (`INTERNAL`) renders an inline error rather than a 404, and the parts-review section
 * wires panels/grids/table per file with section-level (never page-level) read-fault handling. The
 * service + framework seams are mocked; the child components are stubbed so the test stays on the
 * page's wiring decisions (message mapping is proven in the components' own unit tests).
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("@/server/di", () => ({
  projectService: { get: vi.fn() },
  uploadService: { list: vi.fn() },
  nestingParametersService: { getForProject: vi.fn() },
  nestingService: { getLatestJob: vi.fn() },
  preferencesService: { get: vi.fn() },
  billingService: { getPlan: vi.fn() },
  parseService: { listDetected: vi.fn(), listConfirmed: vi.fn() },
}))
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND")
  }),
  // The report download link is a Client Component (it refreshes this page when the PDF tab is left).
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
  getFormatter: vi.fn(async () => ({
    dateTime: () => "1 Jan 2026",
    number: (n: number) => String(n), // hero quick-metrics format numbers/percent (FT-090 redesign)
  })),
}))
vi.mock("@/modules/projects/components/project-status-badge", () => ({
  ProjectStatusBadge: () => <span data-testid="badge" />,
}))
vi.mock("@/modules/projects/components/status-stepper", () => ({
  StatusStepper: () => <div data-testid="stepper" />,
}))
vi.mock("@/modules/projects/components/rename-project-field", () => ({
  RenameProjectField: ({ name }: { name: string }) => <h1>{name}</h1>,
}))
vi.mock("@/modules/projects/components/project-lifecycle-actions", () => ({
  ProjectLifecycleActions: () => <div data-testid="actions" />,
}))
vi.mock("@/modules/uploads/components/uploaded-file-list", () => ({
  UploadedFileList: ({ files }: { files: unknown[] }) => (
    <div data-testid="file-list" data-count={files.length} />
  ),
}))
vi.mock("@/modules/uploads/components/file-upload", () => ({
  FileUpload: () => <div data-testid="file-upload" />,
}))
vi.mock("@/modules/uploads/components/file-status-badge", () => ({
  FileStatusBadge: () => <span data-testid="status-badge" />,
}))
vi.mock("@/modules/parts/components/file-review-panel", () => ({
  FileReviewPanel: ({
    fileId,
    status,
    parseError,
    children,
  }: {
    fileId: string
    status: string
    parseError: string | null
    children?: React.ReactNode
  }) => (
    <div data-testid={`panel-${fileId}`} data-status={status} data-parse-error={parseError ?? ""}>
      {children}
    </div>
  ),
}))
vi.mock("@/modules/parts/components/detected-parts-grid", () => ({
  DetectedPartsGrid: ({ parts }: { parts: { id: string }[] }) => (
    <div data-testid="detected-grid" data-ids={parts.map((p) => p.id).join(",")} />
  ),
}))
vi.mock("@/modules/parts/components/confirmed-parts-table", () => ({
  ConfirmedPartsTable: ({ parts }: { parts: { id: string }[] }) => (
    <div data-testid="confirmed-table" data-ids={parts.map((p) => p.id).join(",")} />
  ),
}))
vi.mock("@/config/env", () => ({ env: { MAX_UPLOAD_BYTES: 100, MAX_UPLOAD_FILES: 3 } }))
vi.mock("./upload-actions", () => ({
  uploadFilesAction: vi.fn(),
  deleteUploadedFileAction: vi.fn(),
}))
vi.mock("./parts-actions", () => ({
  parseAction: vi.fn(),
  confirmPartAction: vi.fn(),
  updateConfirmedPartAction: vi.fn(),
  deleteConfirmedPartAction: vi.fn(),
}))
vi.mock("@/modules/nesting/components/nesting-parameters-form", () => ({
  NestingParametersForm: () => <div data-testid="nesting-form" />,
}))
vi.mock("@/modules/nesting/components/nest-control", () => ({
  NestControl: ({ disabled }: { disabled: boolean }) => (
    <div data-testid="nest-control" data-disabled={String(disabled)} />
  ),
}))
vi.mock("@/modules/nesting/components/nesting-job-summary", () => ({
  NestingJobSummary: ({ job }: { job: { status: string } | null }) => (
    <div data-testid="job-summary" data-status={job?.status ?? "none"} />
  ),
}))
vi.mock("@/modules/nesting/components/format-comparison", () => ({
  FormatComparison: ({ candidates }: { candidates?: readonly unknown[] }) => (
    <div data-testid="format-comparison" data-count={candidates?.length ?? 0} />
  ),
}))
vi.mock("@/modules/nesting/components/sheet-layout", () => ({
  SheetLayout: () => <div data-testid="sheet-layout" />,
}))
vi.mock("@/modules/nesting/components/sheet-layout-viewer", () => ({
  SheetLayoutViewer: ({ sheets }: { sheets: readonly unknown[] }) => (
    <div data-testid="sheet-viewer" data-sheets={String(sheets.length)} />
  ),
}))
vi.mock("./nesting-parameters-actions", () => ({ saveNestingParametersAction: vi.fn() }))
vi.mock("./nesting-actions", () => ({ runNestingAction: vi.fn() }))

const { default: ProjectOverviewPage } = await import("./page")

const A_CUID = "clh1234567890abcdefghijkl"
const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const aProject: Project = {
  id: A_CUID,
  userId: "user_1",
  name: "Bracket batch",
  status: "DRAFT",
  archivedAt: null,
  deletedAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
}

// The stubbed grid/table read only `.id`, so a minimal object stands in for the full view.
const detected = (id: string) => ({ id }) as unknown as DetectedPartView
const confirmed = (id: string) => ({ id }) as unknown as ConfirmedPartView

const uploadedFile = (over: Partial<UploadedFile>): UploadedFile => ({
  id: "f1",
  projectId: A_CUID,
  storageKey: "k",
  originalName: "part.dxf",
  mimeType: "application/octet-stream",
  sizeBytes: 10,
  status: "UPLOADED",
  parseError: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  ...over,
})

const requireUserMock = vi.mocked(requireUser)
const get = vi.mocked(projectService.get)
const listFiles = vi.mocked(uploadService.list)
const listDetected = vi.mocked(parseService.listDetected)
const listConfirmed = vi.mocked(parseService.listConfirmed)
const getParams = vi.mocked(nestingParametersService.getForProject)
const getLatestJob = vi.mocked(nestingService.getLatestJob)
const getPrefs = vi.mocked(preferencesService.get)
const getPlan = vi.mocked(billingService.getPlan)
const notFoundMock = vi.mocked(notFound)

// A minimal-but-runtime-complete NestingResult so the page's real `toSheetLayout` + `toJobSummary` run.
const nestingResult = (status: "DONE" | "FAILED", sheetCount: number) => ({
  job: {
    id: "job1",
    projectId: A_CUID,
    createdByUserId: "user_1",
    mode: "FAST",
    status,
    snapshot: {
      version: 1,
      algorithmVersion: "fast-v1",
      strategy: "FAST",
      generatedAt: "2026-07-12T00:00:00.000Z",
      parameters: { sheetWidth: 1000, sheetHeight: 500, edgeMargin: 10 },
      ordering: "bboxAreaDesc",
      parts: [
        {
          partId: "p1",
          polygon: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
          ],
          boundingBox: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
          quantity: 1,
          rotation: 0,
        },
      ],
    },
    utilization: status === "DONE" ? 0.5 : null,
    wastePercent: status === "DONE" ? 50 : null,
    sheetsRequired: status === "DONE" ? sheetCount : null,
    estimatedWeight: status === "DONE" ? 1 : null,
    estimatedCost: null,
    error: status === "FAILED" ? "PART_TOO_LARGE" : null,
    createdAt: new Date("2026-07-12T00:00:00.000Z"),
  },
  sheets: Array.from({ length: sheetCount }, (_, i) => ({
    id: `s${i}`,
    nestingJobId: "job1",
    index: i,
    placements: [{ partId: "p1", x: 0, y: 0, rotation: 0 }],
    utilization: 0.5,
  })),
})

beforeEach(() => {
  requireUserMock.mockResolvedValue(authedSession)
  listFiles.mockResolvedValue(ok([]))
  listDetected.mockResolvedValue(ok([]))
  listConfirmed.mockResolvedValue(ok([]))
  getParams.mockResolvedValue(ok({} as never))
  getLatestJob.mockResolvedValue(ok(null))
  getPrefs.mockResolvedValue(
    ok({ defaultKerf: 0.2, defaultMinSpacing: 5, defaultEdgeMargin: 10, units: "MM" }),
  )
  getPlan.mockResolvedValue("PRO") // Pro by default so the DONE-job report download link renders
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("ProjectOverviewPage", () => {
  it("calls notFound() on a non-cuid projectId — before touching the service", async () => {
    await expect(
      ProjectOverviewPage({ params: Promise.resolve({ projectId: "not-a-cuid" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND")

    expect(notFoundMock).toHaveBeenCalledOnce()
    expect(get).not.toHaveBeenCalled()
  })

  it("calls notFound() when the service returns NOT_FOUND (missing or foreign)", async () => {
    get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    await expect(
      ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND")

    expect(get).toHaveBeenCalledWith("user_1", A_CUID)
    expect(notFoundMock).toHaveBeenCalledOnce()
  })

  it("renders an inline error on INTERNAL — not a 404", async () => {
    get.mockResolvedValue(err({ code: "INTERNAL" }))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByRole("alert").textContent).toBe("errors.generic")
    expect(notFoundMock).not.toHaveBeenCalled()
  })

  it("renders the overview and the file list when the project loads", async () => {
    get.mockResolvedValue(ok(aProject))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByRole("heading", { name: "Bracket batch" })).toBeTruthy()
    expect(screen.getByTestId("stepper")).toBeTruthy()
    expect(screen.getByTestId("file-list")).toBeTruthy()
    expect(listFiles).toHaveBeenCalledWith("user_1", A_CUID)
    expect(notFoundMock).not.toHaveBeenCalled()
  })

  it("renders an inline file-section error when the list fails — not a 404", async () => {
    get.mockResolvedValue(ok(aProject))
    listFiles.mockResolvedValue(err({ code: "INTERNAL" }))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    // The project summary still renders; the file section shows the mapped error key.
    expect(screen.getByRole("heading", { name: "Bracket batch" })).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toBe("errors.generic")
    expect(screen.queryByTestId("file-list")).toBeNull()
    expect(notFoundMock).not.toHaveBeenCalled()
  })

  it("renders a review panel + detected grid for a PARSED file", async () => {
    get.mockResolvedValue(ok(aProject))
    listFiles.mockResolvedValue(ok([uploadedFile({ id: "f1", status: "PARSED" })]))
    listDetected.mockResolvedValue(ok([detected("dp_1"), detected("dp_2")]))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("panel-f1").getAttribute("data-status")).toBe("PARSED")
    expect(screen.getByTestId("detected-grid").getAttribute("data-ids")).toBe("dp_1,dp_2")
    expect(listDetected).toHaveBeenCalledWith("user_1", "f1")
    expect(notFoundMock).not.toHaveBeenCalled()
  })

  it("passes the parseError token to a FAILED file's panel and renders no grid", async () => {
    get.mockResolvedValue(ok(aProject))
    listFiles.mockResolvedValue(
      ok([uploadedFile({ id: "f1", status: "FAILED", parseError: "UNREADABLE" })]),
    )

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("panel-f1").getAttribute("data-parse-error")).toBe("UNREADABLE")
    expect(screen.queryByTestId("detected-grid")).toBeNull()
    // A FAILED file is never read for detected parts.
    expect(listDetected).not.toHaveBeenCalled()
  })

  it("renders the confirmed table with the service rows", async () => {
    get.mockResolvedValue(ok(aProject))
    listConfirmed.mockResolvedValue(ok([confirmed("cp_1"), confirmed("cp_2")]))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("confirmed-table").getAttribute("data-ids")).toBe("cp_1,cp_2")
  })

  it("shows an inline section error (not a 404) when listDetected faults", async () => {
    get.mockResolvedValue(ok(aProject))
    listFiles.mockResolvedValue(ok([uploadedFile({ id: "f1", status: "PARSED" })]))
    listDetected.mockResolvedValue(err({ code: "INTERNAL" }))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByRole("alert").textContent).toBe("errors.generic")
    expect(screen.queryByTestId("detected-grid")).toBeNull()
    expect(notFoundMock).not.toHaveBeenCalled()
  })

  it("shows an inline section error (not a 404) when listConfirmed faults", async () => {
    get.mockResolvedValue(ok(aProject))
    listConfirmed.mockResolvedValue(err({ code: "INTERNAL" }))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByRole("alert").textContent).toBe("errors.generic")
    expect(screen.queryByTestId("confirmed-table")).toBeNull()
    expect(notFoundMock).not.toHaveBeenCalled()
  })

  it("leaves the confirmed table unchanged when a re-parse changes the detected set", async () => {
    get.mockResolvedValue(ok(aProject))
    listFiles.mockResolvedValue(ok([uploadedFile({ id: "f1", status: "PARSED" })]))
    listConfirmed.mockResolvedValue(ok([confirmed("cp_1")]))

    listDetected.mockResolvedValue(ok([detected("dp_A")]))
    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))
    expect(screen.getByTestId("detected-grid").getAttribute("data-ids")).toBe("dp_A")
    expect(screen.getByTestId("confirmed-table").getAttribute("data-ids")).toBe("cp_1")
    cleanup()

    // A re-parse yields a different detected set; the confirmed snapshot is untouched (parent invariant).
    listDetected.mockResolvedValue(ok([detected("dp_B")]))
    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))
    expect(screen.getByTestId("detected-grid").getAttribute("data-ids")).toBe("dp_B")
    expect(screen.getByTestId("confirmed-table").getAttribute("data-ids")).toBe("cp_1")
  })

  it("renders the nesting section with the control disabled for a not-ready (DRAFT) project", async () => {
    get.mockResolvedValue(ok(aProject)) // DRAFT

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("nest-control").dataset.disabled).toBe("true")
    expect(screen.getByTestId("job-summary").dataset.status).toBe("none")
    expect(getLatestJob).toHaveBeenCalledWith("user_1", A_CUID)
    expect(screen.queryByTestId("sheet-viewer")).toBeNull() // never nested → no viewer
    expect(screen.queryByRole("link", { name: "download" })).toBeNull() // and no report download
  })

  it("enables the control once the project is PARTS_READY", async () => {
    get.mockResolvedValue(ok({ ...aProject, status: "PARTS_READY" }))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("nest-control").dataset.disabled).toBe("false")
  })

  it("disables the control for an archived project even at PARTS_READY", async () => {
    get.mockResolvedValue(
      ok({ ...aProject, status: "PARTS_READY", archivedAt: new Date("2026-01-02T00:00:00Z") }),
    )

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("nest-control").dataset.disabled).toBe("true")
  })

  it("passes the latest job to the summary and renders the layout viewer for a DONE job", async () => {
    get.mockResolvedValue(ok({ ...aProject, status: "NESTED" }))
    getLatestJob.mockResolvedValue(ok(nestingResult("DONE", 1) as never))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("job-summary").dataset.status).toBe("DONE")
    expect(screen.getByTestId("sheet-viewer").dataset.sheets).toBe("1")
    // FT-080: a DONE job offers a PDF report link to the report route, opened in a new tab.
    const reportLink = screen.getByRole("link", { name: "download" })
    expect(reportLink.getAttribute("href")).toContain("/api/reports/")
    expect(reportLink.getAttribute("target")).toBe("_blank")
  })

  it("exposes every sheet to the viewer for a multi-sheet job", async () => {
    get.mockResolvedValue(ok({ ...aProject, status: "NESTED" }))
    getLatestJob.mockResolvedValue(ok(nestingResult("DONE", 3) as never))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("sheet-viewer").dataset.sheets).toBe("3")
  })

  it("shows an upgrade link (not a report download) for a Free user on a DONE job (FT-100)", async () => {
    get.mockResolvedValue(ok({ ...aProject, status: "NESTED" }))
    getLatestJob.mockResolvedValue(ok(nestingResult("DONE", 1) as never))
    getPlan.mockResolvedValue("FREE") // reports are Pro-only

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.queryByRole("link", { name: "download" })).toBeNull() // no report download for Free
    expect(screen.getByRole("link", { name: "upgrade" }).getAttribute("href")).toBe(
      "/dashboard/billing",
    )
  })

  it("shows the summary but no viewer for a FAILED job", async () => {
    get.mockResolvedValue(ok({ ...aProject, status: "PARTS_READY" }))
    getLatestJob.mockResolvedValue(ok(nestingResult("FAILED", 0) as never))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByTestId("job-summary").dataset.status).toBe("FAILED")
    expect(screen.queryByTestId("sheet-viewer")).toBeNull()
    expect(screen.queryByRole("link", { name: "download" })).toBeNull() // no report for a FAILED job
  })

  it("shows an inline invalid-data error for a DONE job with zero sheets", async () => {
    get.mockResolvedValue(ok({ ...aProject, status: "NESTED" }))
    getLatestJob.mockResolvedValue(ok(nestingResult("DONE", 0) as never))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.queryByTestId("sheet-viewer")).toBeNull()
    expect(screen.getByText("viewer.invalidData")).toBeTruthy()
  })

  it("renders an inline nesting-section error when getLatestJob fails — not a 404", async () => {
    get.mockResolvedValue(ok(aProject))
    getLatestJob.mockResolvedValue(err({ code: "INTERNAL" }))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByRole("heading", { name: "Bracket batch" })).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toBe("errors.generic")
    expect(screen.queryByTestId("job-summary")).toBeNull()
    expect(screen.queryByTestId("sheet-viewer")).toBeNull()
    expect(notFoundMock).not.toHaveBeenCalled()
  })
})
