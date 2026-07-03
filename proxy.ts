import { type NextRequest, NextResponse } from "next/server"

/**
 * Request proxy (Next.js 16's renamed middleware) — FT-010 · R8.
 *
 * ⚠️ **This makes NO authentication or authorization decision and reads NO session.**
 * Enforcing auth here would be exploitable (CVE-2025-29927, spoofable
 * `x-middleware-subrequest`). Auth is decided **server-side** in `requireUser`
 * (`src/server/auth/session.ts`).
 *
 * Its only job: forward the incoming path (+ query) as an `x-pathname` request header, since a
 * Server Component (the `(dashboard)` layout) cannot read its own request path. That header is
 * **untrusted input** — every consumer re-validates it through `toSafeInternalPath` before
 * using it as a redirect target, so a spoofed value degrades to a safe internal fallback and
 * can never grant access.
 */
export function proxy(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers)
  headers.set("x-pathname", `${request.nextUrl.pathname}${request.nextUrl.search}`)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  // Run on application routes only — skip Next internals, static assets, and API routes
  // (the auth handler under /api decides its own responses).
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
}
