import { NextResponse } from "next/server"

import { nestingErrorPresentation } from "@/modules/nesting/map-nesting-error"
import type { NestingError } from "@/modules/nesting/services/nesting.service"
import { logger } from "@/server/observability/logger"

/**
 * Shared HTTP responses for the nesting API routes (FT-060 · R4). Mirrors `app/api/parts/http.ts`:
 * the status/body mapping lives in one place so `route.ts` never builds a response inline. A
 * `NestingError` becomes `{ error: <code> }` at the status from `nestingErrorPresentation`; the `cause`
 * is **logged (5xx only), never sent** — no internal detail leaks to the client.
 */

/** No authenticated session — a JSON 401 (never a redirect: a fetch client can't follow it). */
export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })

/** Zod rejected the body/params (or the body wasn't JSON) — a 400 before the service is called. */
export const badRequest = (): NextResponse =>
  NextResponse.json({ error: "VALIDATION" }, { status: 400 })

/** Parse a JSON body; a non-JSON / wrong-Content-Type body throws → the caller returns `badRequest()`. */
export const readJson = async (request: Request): Promise<unknown> => request.json()

export const nestingErrorResponse = (error: NestingError): NextResponse => {
  const { status } = nestingErrorPresentation[error.code]
  // Only a 5xx is an unexpected server fault worth logging; 4xx are normal client outcomes.
  if (status >= 500) logger.error(error.cause ?? new Error(`nesting error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
