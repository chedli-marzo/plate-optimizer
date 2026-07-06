import { NextResponse } from "next/server"

import { partsListQuerySchema } from "@/modules/parts/validators"
import { getServerSession } from "@/server/auth/session"
import { parseService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, partErrorResponse, unauthorized } from "./http"

/**
 * Parts read API (FT-040 · R5). Thin transport over `parseService`: authenticate → validate the
 * exclusive-or scope (R5 `partsListQuerySchema`) → call the service → map the `Result`. `?fileId=`
 * lists **detected** parts (for a file), `?projectId=` lists **confirmed** parts (for a project);
 * supplying both or neither is a 400. The two response shapes intentionally differ (distinct DTOs).
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  const params = new URL(request.url).searchParams
  const parsed = partsListQuerySchema.safeParse({
    fileId: params.get("fileId") ?? undefined,
    projectId: params.get("projectId") ?? undefined,
  })
  if (!parsed.success) return badRequest()

  const { fileId, projectId } = parsed.data
  if (fileId !== undefined) {
    const result = await parseService.listDetected(session.user.id, fileId)
    if (!result.ok) return partErrorResponse(result.error)
    return NextResponse.json({ detected: result.value })
  }
  if (projectId !== undefined) {
    const result = await parseService.listConfirmed(session.user.id, projectId)
    if (!result.ok) return partErrorResponse(result.error)
    return NextResponse.json({ confirmed: result.value })
  }

  // Unreachable — the exclusive-or refine guarantees exactly one param — but keeps the type total.
  return badRequest()
})
