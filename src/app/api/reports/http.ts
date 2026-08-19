import { NextResponse } from "next/server"

import { reportErrorPresentation } from "@/modules/reports"
import type { ReportError } from "@/modules/reports"
import { logger } from "@/server/observability/logger"

/**
 * Shared HTTP responses for the report API route (FT-080 · R2). Mirrors `app/api/nesting/http.ts`: the
 * status/body mapping lives here so `route.ts` never builds an error response inline. A `ReportError`
 * becomes `{ error: <code> }` at the status from `reportErrorPresentation`; the `cause` is **logged
 * (5xx only), never sent** — no internal detail leaks. The success path (a PDF stream) is built in the
 * route itself.
 */

/** No authenticated session — a JSON 401 (never a redirect: a fetch/download client can't follow it). */
export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })

/** Zod rejected the path param — a 400 before the service is called. */
export const badRequest = (): NextResponse =>
  NextResponse.json({ error: "VALIDATION" }, { status: 400 })

export const reportErrorResponse = (error: ReportError): NextResponse => {
  const { status } = reportErrorPresentation[error.code]
  if (status >= 500) logger.error(error.cause ?? new Error(`report error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
