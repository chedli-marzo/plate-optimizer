import { NextResponse } from "next/server"

import { projectValidators } from "@/modules/projects/validators"
import { getServerSession } from "@/server/auth/session"
import { projectService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, noContent, projectErrorResponse, readJson, unauthorized } from "../http"

/**
 * Single-project API (FT-020 · R4). Same thin-transport contract as the collection route.
 * A foreign or missing id both surface as `404` (the service maps ownership absence to
 * `NOT_FOUND`) — non-enumerating. `params` is a Promise in Next 16.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type RouteContext = { params: Promise<{ id: string }> }

export const GET = withRequestContext(
  async (_request: Request, ctx: RouteContext): Promise<NextResponse> => {
    const session = await getServerSession()
    if (!session) return unauthorized()

    const parsed = projectValidators.idParam.safeParse(await ctx.params)
    if (!parsed.success) return badRequest()

    const result = await projectService.get(session.user.id, parsed.data.id)
    if (!result.ok) return projectErrorResponse(result.error)
    return NextResponse.json({ project: result.value })
  },
)

export const PATCH = withRequestContext(
  async (request: Request, ctx: RouteContext): Promise<NextResponse> => {
    const session = await getServerSession()
    if (!session) return unauthorized()

    const id = projectValidators.idParam.safeParse(await ctx.params)
    if (!id.success) return badRequest()
    const body = projectValidators.rename.safeParse(await readJson(request))
    if (!body.success) return badRequest()

    const result = await projectService.rename(session.user.id, id.data.id, body.data.name)
    if (!result.ok) return projectErrorResponse(result.error)
    return noContent()
  },
)

export const DELETE = withRequestContext(
  async (_request: Request, ctx: RouteContext): Promise<NextResponse> => {
    const session = await getServerSession()
    if (!session) return unauthorized()

    const parsed = projectValidators.idParam.safeParse(await ctx.params)
    if (!parsed.success) return badRequest()

    const result = await projectService.delete(session.user.id, parsed.data.id)
    if (!result.ok) return projectErrorResponse(result.error)
    return noContent()
  },
)
