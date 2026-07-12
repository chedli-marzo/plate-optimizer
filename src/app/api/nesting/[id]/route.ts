import { NextResponse } from "next/server"

import { jobIdSchema } from "@/modules/nesting/validators/nesting-run-validators"
import { getServerSession } from "@/server/auth/session"
import { nestingService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, nestingErrorResponse, unauthorized } from "../http"

/**
 * Nesting poll API (FT-060 · R4). Thin transport over `nestingService.getJob`: authenticate → validate
 * the `{ id }` path param → call the service → map the `Result`. A foreign or missing job both surface as
 * `404` (the service owner-checks `job.projectId`) — non-enumerating. The endpoint exists so the future
 * async (Inngest) path is a drop-in; in the sync MVP the job is already `DONE`/`FAILED`. `params` is a
 * Promise in Next 16.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ id: string }> }

export const GET = withRequestContext(
  async (_request: Request, ctx: RouteContext): Promise<NextResponse> => {
    const session = await getServerSession()
    if (!session) return unauthorized()

    const parsed = jobIdSchema.safeParse(await ctx.params)
    if (!parsed.success) return badRequest()

    const result = await nestingService.getJob(session.user.id, parsed.data.id)
    if (!result.ok) return nestingErrorResponse(result.error)
    return NextResponse.json(result.value) // 200 — { job, sheets }
  },
)
