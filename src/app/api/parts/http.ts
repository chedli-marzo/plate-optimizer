import { NextResponse } from "next/server"

import { partErrorPresentation } from "@/modules/parts/map-part-error"
import type { PartError } from "@/modules/parts/services/parse.service"
import { logger } from "@/server/observability/logger"

/**
 * Shared HTTP responses for the parts API routes (FT-040 · R5). Mirrors `app/api/uploads/http.ts`:
 * the status/body mapping lives in one place so `route.ts` never builds a response inline. A
 * `PartError` becomes `{ error: <code> }` at the status from `partErrorPresentation`; the `cause` is
 * **logged (5xx only), never sent** — no internal detail leaks to the client.
 */

/** No authenticated session — a JSON 401 (never a redirect: a fetch client can't follow it). */
export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })

/** Zod rejected the body/query (or the body wasn't JSON) — a 400 before the service is called. */
export const badRequest = (): NextResponse =>
  NextResponse.json({ error: "VALIDATION" }, { status: 400 })

export const partErrorResponse = (error: PartError): NextResponse => {
  const { status } = partErrorPresentation[error.code]
  // Only a 5xx is an unexpected server fault worth logging; 4xx are normal client outcomes.
  if (status >= 500) logger.error(error.cause ?? new Error(`part error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
