import { NextResponse } from "next/server"

import { projectValidators } from "@/modules/projects/validators"
import { getServerSession } from "@/server/auth/session"
import { projectService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, projectErrorResponse, readJson, unauthorized } from "./http"

/**
 * Project collection API (FT-020 · R4). Thin transport over `projectService`: authenticate
 * → validate (R3 schemas) → call the service → map the `Result`. No business logic, no
 * ownership decision here (the service owns both). Prisma needs the Node runtime; the
 * session read makes every response dynamic.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  // Query values arrive as strings; the schema coerces `limit` and defaults `filter`/`limit`.
  const params = new URL(request.url).searchParams
  const parsed = projectValidators.listQuery.safeParse({
    filter: params.get("filter") ?? undefined,
    cursor: params.get("cursor") ?? undefined,
    limit: params.get("limit") ?? undefined,
  })
  if (!parsed.success) return badRequest()

  const result = await projectService.list(session.user.id, parsed.data)
  if (!result.ok) return projectErrorResponse(result.error)
  return NextResponse.json(result.value)
})

export const POST = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  const parsed = projectValidators.create.safeParse(await readJson(request))
  if (!parsed.success) return badRequest()

  const result = await projectService.create(session.user.id, { name: parsed.data.name })
  if (!result.ok) return projectErrorResponse(result.error)
  return NextResponse.json({ project: result.value }, { status: 201 })
})
