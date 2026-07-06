import { NextResponse } from "next/server"

import { parseRequestSchema } from "@/modules/parts/validators"
import { getServerSession } from "@/server/auth/session"
import { parseService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, partErrorResponse, unauthorized } from "../http"

/**
 * Parse trigger API (FT-040 · R5). Thin transport over `parseService.parse`: authenticate → validate
 * the `{ fileId }` body (R5 `parseRequestSchema`) → call the service → map the `Result`. No business
 * logic (ownership, the parse lock, the atomic persist all live in the service). Node runtime for
 * Prisma + the DXF parser; the session read makes every response dynamic.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  // A non-JSON body (bad payload OR wrong Content-Type) throws here — a distinct 400 branch from a
  // well-formed body that fails the schema below.
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return badRequest()
  }

  const parsed = parseRequestSchema.safeParse(body)
  if (!parsed.success) return badRequest()

  const result = await parseService.parse(session.user.id, parsed.data.fileId)
  if (!result.ok) return partErrorResponse(result.error)

  // 200, not 201: a parse is an operation, not a resource creation. An empty-but-readable DXF
  // (detected: [] + warnings) is still a success.
  return NextResponse.json(
    { detected: result.value.detected, warnings: result.value.warnings },
    { status: 200 },
  )
})
