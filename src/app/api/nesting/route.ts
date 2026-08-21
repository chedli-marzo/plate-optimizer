import { NextResponse } from "next/server"

import { runNestingSchema } from "@/modules/nesting/validators/nesting-run-validators"
import { getServerSession } from "@/server/auth/session"
import { nestingService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, nestingErrorResponse, readJson, unauthorized } from "./http"

/**
 * Nesting run API (FT-060 · R4). Thin transport over `nestingService.run`: authenticate → validate the
 * `{ projectId }` body (R3 `runNestingSchema`) → call the service → map the `Result`. No business logic
 * (ownership, the readiness gate, the work cap, the atomic persist + status advance all live in the
 * service). Node runtime for Prisma + the packer; the session read makes every response dynamic.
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
    body = await readJson(request)
  } catch {
    return badRequest()
  }

  const parsed = runNestingSchema.safeParse(body)
  if (!parsed.success) return badRequest()

  const result = await nestingService.run(session.user.id, parsed.data.projectId, parsed.data.mode)
  if (!result.ok) return nestingErrorResponse(result.error)

  // 201 Created — a run persists an immutable NestingJob resource with its own poll URL (contrast the
  // parse route's 200: a parse is an operation, not a resource). Location points at the poll endpoint.
  return NextResponse.json(result.value, {
    status: 201,
    headers: { Location: `/api/nesting/${result.value.job.id}` },
  })
})
