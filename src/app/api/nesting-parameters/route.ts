import { NextResponse } from "next/server"

import { nestingParametersScopeSchema } from "@/modules/nesting/validators"
import { getServerSession } from "@/server/auth/session"
import { nestingParametersService } from "@/server/di"
import { withRequestContext } from "@/server/observability/with-request-context"

import { badRequest, nestingParamsErrorResponse, unauthorized } from "./http"

/**
 * Nesting-parameters API (FT-050 · R3). Thin transport over `nestingParametersService`: authenticate →
 * validate → call the service → map the `Result`. One resource, one path, two methods:
 * `GET ?projectId=` returns the saved values or the defaults; `PUT` upserts the project's single
 * parameter set (idempotent replace). No business logic here — ownership + validation + the upsert all
 * live in the service. Node runtime for Prisma; the session read makes every response dynamic.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  const params = new URL(request.url).searchParams
  const parsed = nestingParametersScopeSchema.safeParse({
    projectId: params.get("projectId") ?? undefined,
  })
  if (!parsed.success) return badRequest()

  const result = await nestingParametersService.getForProject(
    session.user.id,
    parsed.data.projectId,
  )
  if (!result.ok) return nestingParamsErrorResponse(result.error)

  return NextResponse.json({ parameters: result.value })
})

export const PUT = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  // A non-JSON body (bad payload OR wrong Content-Type) throws here — a distinct 400 branch from a
  // well-formed body that fails the scope/field schema below.
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return badRequest()
  }

  const scope = nestingParametersScopeSchema.safeParse(body)
  if (!scope.success) return badRequest()

  // The service runs `validateNestingParameters` on the fields (→ INVALID_FIELDS → 400).
  const result = await nestingParametersService.saveForProject(
    session.user.id,
    scope.data.projectId,
    body,
  )
  if (!result.ok) return nestingParamsErrorResponse(result.error)

  return NextResponse.json({ parameters: result.value }, { status: 200 })
})
