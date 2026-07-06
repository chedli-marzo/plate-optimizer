import { NextResponse, type NextRequest } from "next/server"

import { REQUEST_ID_HEADER } from "@/server/observability/request-id"

/**
 * Request proxy (Next.js 16's renamed middleware) — FT-000 · R8 (request correlation,
 * ADR-013) + FT-010 · R8 (path forwarding). One proxy file only: Next loads a single
 * `proxy.ts`, so both concerns live here.
 *
 * ⚠️ **Makes NO authentication or authorization decision and reads NO session.** Enforcing
 * auth here would be exploitable (CVE-2025-29927, spoofable `x-middleware-subrequest`). Auth
 * is decided **server-side** in `requireUser` (`src/server/auth/session.ts`).
 *
 * Two jobs, both header plumbing, on the Node.js runtime (Next 16 default — no `runtime` key):
 * 1. **Correlation:** reuse an incoming `x-request-id` (e.g. from a proxy/CDN) or mint one,
 *    forward it on the request, echo it on the response so logs and clients correlate.
 * 2. **Path forwarding:** expose the incoming path (+ query) as `x-pathname` so a Server
 *    Component (the `(dashboard)`/`(auth)` layouts) can read its own request path. That header
 *    is **untrusted input** — every consumer re-validates it via `toSafeInternalPath` before
 *    using it as a redirect target, so a spoofed value degrades to a safe internal fallback and
 *    can never grant access.
 *
 * Kept dependency-light — no Pino, no app imports beyond the shared header constant.
 */
export default function proxy(request: NextRequest): NextResponse {
  const requestId = request.headers.get(REQUEST_ID_HEADER) ?? crypto.randomUUID()

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set(REQUEST_ID_HEADER, requestId)
  requestHeaders.set("x-pathname", `${request.nextUrl.pathname}${request.nextUrl.search}`)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set(REQUEST_ID_HEADER, requestId)
  return response
}

export const config = {
  // All routes except Next internals and static assets. `/api` is INCLUDED so `x-request-id`
  // covers the health probe and the auth handler. (Node.js runtime — no `runtime` key.)
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}
