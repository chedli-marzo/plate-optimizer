import { NextResponse } from "next/server"

// App version for the health payload — not env, not a domain concern.
import { version } from "../../../../package.json"
import { checkDatabaseConnection } from "@/server/db"
import { logger } from "@/server/observability/logger"
import { withRequestContext } from "@/server/observability/with-request-context"

// Prisma requires the Node runtime; the probe must reflect live DB state, never a
// cached response.
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" } as const

/**
 * Health endpoint (FT-000 · R6).
 *
 * Uptime monitoring + deployment verification. Delegates the DB check to the infra
 * layer (`checkDatabaseConnection` → raw `SELECT 1`, never a domain model) so the
 * route holds no data access. No auth. Returns 200 when the DB is reachable, 503
 * otherwise; the underlying DB error is logged, never leaked to the response body.
 */
export const GET = withRequestContext(async (): Promise<NextResponse> => {
  const timestamp = new Date().toISOString()
  const result = await checkDatabaseConnection()

  if (result.ok) {
    return NextResponse.json(
      { status: "ok", database: "connected", version, timestamp },
      { headers: NO_STORE },
    )
  }

  logger.error(result.error.cause ?? result.error)
  return NextResponse.json(
    { status: "degraded", database: "unreachable", version, timestamp },
    { status: 503, headers: NO_STORE },
  )
})
