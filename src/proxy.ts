import { NextResponse, type NextRequest } from "next/server"

import { REQUEST_ID_HEADER } from "@/server/observability/request-id"

/**
 * Request-correlation proxy (FT-000 · R8, ADR-013).
 *
 * Next.js 16 renames `middleware.ts` → `proxy.ts` (function `middleware` → `proxy`),
 * running on the Node.js runtime. Reuses an incoming `x-request-id` (e.g. from a
 * proxy/CDN) or mints one, forwards it on the request, and echoes it on the response
 * so logs and clients can correlate. Kept dependency-light — no Pino, no app imports
 * beyond the shared header constant.
 */
export default function proxy(request: NextRequest): NextResponse {
  const requestId = request.headers.get(REQUEST_ID_HEADER) ?? crypto.randomUUID()

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set(REQUEST_ID_HEADER, requestId)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set(REQUEST_ID_HEADER, requestId)
  return response
}

export const config = {
  // All routes except Next internals and static assets.
  // (Proxy always runs on the Node.js runtime in Next 16 — no `runtime` key.)
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
