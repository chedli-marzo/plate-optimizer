// FT-080 · R1 — report view-model + PDF renderer. The service/route (R2) import these; nothing here
// imports the PDF engine except `render-report` (the engine boundary).
export {
  toReportModel,
  type ReportModel,
  type ReportSource,
  type ReportSummary,
  type ReportMetrics,
  type ReportMaterial,
  type ReportCost,
} from "./report-model"
export type { ReportLabels } from "./report-labels"
export { renderReportPdf } from "./render-report"
// FT-080 · R2 — service + error map + validators (wired in DI; consumed by the route).
export {
  createReportService,
  type ReportService,
  type ReportError,
  type ReportErrorCode,
  type GeneratedReport,
} from "./report.service"
export { reportErrorPresentation } from "./map-report-error"
export { reportParamsSchema, type ReportParams } from "./validators"
