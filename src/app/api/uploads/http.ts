import { NextResponse } from "next/server"

import { uploadErrorPresentation } from "@/modules/uploads/map-upload-error"
import type { UploadError } from "@/modules/uploads/services/upload.service"
import { logger } from "@/server/observability/logger"

/**
 * Shared HTTP responses for the upload API route (FT-030 · R5). Mirrors `app/api/projects/http.ts`:
 * the status/body mapping lives in one place so `route.ts` never builds a response inline. An
 * `UploadError` becomes `{ error: <code> }` at the status from `uploadErrorPresentation`; the
 * `cause` is **logged (5xx only), never sent** — no internal detail leaks to the client.
 */

/** No authenticated session — a JSON 401 (never a redirect: a fetch client can't follow it). */
export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })

/** Zod rejected the `projectId` param/field — a 400 before the service is ever called. */
export const badRequest = (): NextResponse =>
  NextResponse.json({ error: "VALIDATION" }, { status: 400 })

/** Coarse pre-parse guard: `Content-Length` past the absolute batch ceiling → 413. */
export const payloadTooLarge = (): NextResponse =>
  NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 })

export const uploadErrorResponse = (error: UploadError): NextResponse => {
  const { status } = uploadErrorPresentation[error.code]
  // Only a 5xx is an unexpected server fault worth logging; 4xx are normal client outcomes.
  if (status >= 500) logger.error(error.cause ?? new Error(`upload error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
