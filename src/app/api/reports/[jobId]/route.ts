import { NextResponse } from "next/server"
import { getTranslations } from "next-intl/server"

import { reportParamsSchema, type ReportLabels } from "@/modules/reports"
import { getServerSession } from "@/server/auth/session"
import { reportService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, reportErrorResponse, unauthorized } from "../http"

/**
 * PDF report API (FT-080 · R2). Thin transport over `reportService.generate`: authenticate → validate the
 * `{ jobId }` path param → build the localized PDF label bundle (request locale) → call the service → map
 * the `Result`. A foreign or missing job both surface as `404` (the service owner-checks through the
 * project) — non-enumerating; a non-`DONE` job → `409`. On success, streams `application/pdf`
 * **inline** (`Content-Disposition: inline`) so the browser opens it in a new tab rather than forcing a
 * download; the `filename` is still supplied so a save keeps the report name. `runtime = "nodejs"`
 * (react-pdf needs Node); `params` is a Promise in Next 16.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ jobId: string }> }

export const GET = withRequestContext(
  async (_request: Request, ctx: RouteContext): Promise<NextResponse> => {
    const session = await getServerSession()
    if (!session) return unauthorized()

    const parsed = reportParamsSchema.safeParse(await ctx.params)
    if (!parsed.success) return badRequest()

    const t = await getTranslations("reports")
    const labels: ReportLabels = {
      title: t("pdf.title"),
      projectHeading: t("pdf.projectHeading"),
      status: t("pdf.status"),
      runAt: t("pdf.runAt"),
      mode: t("pdf.mode"),
      metricsHeading: t("pdf.metricsHeading"),
      utilization: t("pdf.utilization"),
      waste: t("pdf.waste"),
      sheetsRequired: t("pdf.sheetsRequired"),
      materialHeading: t("pdf.materialHeading"),
      materialName: t("pdf.materialName"),
      sheetSize: t("pdf.sheetSize"),
      thickness: t("pdf.thickness"),
      density: t("pdf.density"),
      weight: t("pdf.weight"),
      costHeading: t("pdf.costHeading"),
      pricePerSheet: t("pdf.pricePerSheet"),
      pricePerKg: t("pdf.pricePerKg"),
      totalCost: t("pdf.totalCost"),
      notComputed: t("pdf.notComputed"),
      notSpecified: t("pdf.notSpecified"),
      sheetsHeading: t("pdf.sheetsHeading"),
      sheet: (n) => t("pdf.sheet", { n }),
      sheetUtilization: t("pdf.sheetUtilization"),
    }

    const result = await reportService.generate(session.user.id, parsed.data.jobId, labels)
    if (!result.ok) return reportErrorResponse(result.error)

    return new NextResponse(new Uint8Array(result.value.body), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${result.value.filename}"`,
        "Cache-Control": "private, no-store",
      },
    })
  },
)
