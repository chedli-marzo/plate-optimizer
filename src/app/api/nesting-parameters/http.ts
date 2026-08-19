import { NextResponse } from "next/server"

import { nestingParamsErrorPresentation } from "@/modules/nesting"
import type { NestingParamsError } from "@/modules/nesting"
import { logger } from "@/server/observability/logger"

/**
 * Shared HTTP responses for the nesting-parameters API route (FT-050 · R3). Mirrors
 * `app/api/parts/http.ts`: the status/body mapping lives in one place so `route.ts` never builds a
 * response inline. A `NestingParamsError` becomes `{ error: <code> }` at the status from
 * `nestingParamsErrorPresentation`; the `cause` is **logged (5xx only), never sent** — no internal
 * detail leaks to the client.
 */

/** No authenticated session — a JSON 401 (never a redirect: a fetch client can't follow it). */
export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })

/** Zod rejected the query/body (or the body wasn't JSON) — a 400 before the service is called. */
export const badRequest = (): NextResponse =>
  NextResponse.json({ error: "VALIDATION" }, { status: 400 })

export const nestingParamsErrorResponse = (error: NestingParamsError): NextResponse => {
  const { status } = nestingParamsErrorPresentation[error.code]
  // Only a 5xx is an unexpected server fault worth logging; 4xx are normal client outcomes.
  if (status >= 500) logger.error(error.cause ?? new Error(`nesting params error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
