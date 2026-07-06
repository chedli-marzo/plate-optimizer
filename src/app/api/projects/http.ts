import { NextResponse } from "next/server"

import { projectErrorPresentation } from "@/modules/projects/map-project-error"
import type { ProjectError } from "@/modules/projects/services/project.service"
import { logger } from "@/server/observability/logger"

/**
 * Shared HTTP responses for the project API routes (FT-020 · R4). Keeps the mapping in one
 * place so `route.ts` and `[id]/route.ts` never build a status/body inline. A `ProjectError`
 * becomes `{ error: <code> }` at the status from `projectErrorPresentation`; the `cause` is
 * **logged (for 5xx only), never sent** — no internal detail leaks to the client.
 */

/** No authenticated session — a JSON 401 (never a redirect: a fetch client can't follow it). */
export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })

/** Zod rejected the body/param/query — a 400 before the service is ever called. */
export const badRequest = (): NextResponse =>
  NextResponse.json({ error: "VALIDATION" }, { status: 400 })

/** Successful mutation with no representation to return (rename/delete). */
export const noContent = (): NextResponse => new NextResponse(null, { status: 204 })

export const projectErrorResponse = (error: ProjectError): NextResponse => {
  const { status } = projectErrorPresentation[error.code]
  // Only a 5xx is an unexpected server fault worth logging; 4xx are normal client outcomes.
  if (status >= 500) logger.error(error.cause ?? new Error(`project error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}

/** Parse a JSON body, returning `undefined` (→ validation 400) instead of throwing on garbage. */
export const readJson = async (request: Request): Promise<unknown> => {
  try {
    return await request.json()
  } catch {
    return undefined
  }
}
