import "server-only"

import { REQUEST_ID_HEADER } from "./request-id"
import { runWithRequestId } from "./request-context"

/**
 * Wrap a Route Handler so its work runs inside the request-id context (FT-000 · R8).
 *
 * Reads the `x-request-id` set by the proxy (falls back to a fresh id if the route is
 * hit directly), then runs the handler inside `runWithRequestId` so the server logger
 * stamps every record with it.
 *
 *   export const GET = withRequestContext(async (request) => { ... })
 *
 * Extra handler arguments are forwarded, so a dynamic route's context
 * (`{ params }`) reaches the handler unchanged:
 *
 *   export const GET = withRequestContext(async (request, ctx) => { ... })
 */
export const withRequestContext =
  <T, A extends unknown[]>(handler: (request: Request, ...args: A) => Promise<T>) =>
  (request: Request, ...args: A): Promise<T> => {
    const requestId = request.headers.get(REQUEST_ID_HEADER) ?? crypto.randomUUID()
    return runWithRequestId(requestId, () => handler(request, ...args))
  }
