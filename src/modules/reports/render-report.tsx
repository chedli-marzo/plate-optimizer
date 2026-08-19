import "server-only"

import { renderToBuffer } from "@react-pdf/renderer"

import type { ReportLabels } from "./report-labels"
import { ReportDocument } from "./report-document"
import type { ReportModel } from "./report-model"

/**
 * The engine boundary (FT-080 · R1) — the ONLY module that turns a {@link ReportModel} into PDF bytes.
 * The service + route depend on this signature, never on `@react-pdf/renderer`, so swapping the engine
 * (e.g. to `pdfkit`) or the output format changes only this file. `server-only`: react-pdf renders in Node.
 *
 * Deterministic given `(model, labels)` — no clock, no RNG, no I/O beyond the in-memory render.
 */
export async function renderReportPdf(model: ReportModel, labels: ReportLabels): Promise<Buffer> {
  return renderToBuffer(<ReportDocument model={model} labels={labels} />)
}
