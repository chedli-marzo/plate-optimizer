import { createAuthClient } from "better-auth/react"

import { clientEnv } from "@/config/env.client"

/**
 * Better Auth React client (FT-010 · R3) — **client-safe**, no `server-only`.
 *
 * The only auth import a Client Component may use. Talks exclusively to this app's own
 * `/api/auth/*` endpoints via `NEXT_PUBLIC_APP_URL` (the client env var — never the
 * server-only `BETTER_AUTH_URL`, which would pull a server module into the client graph).
 *
 * Prefer the named `signIn` / `signUp` / `signOut` / `useSession` exports. `authClient`
 * is exported only for advanced Better Auth APIs not re-exported individually — not as a
 * second way to do the common actions.
 */
export const authClient = createAuthClient({
  baseURL: clientEnv.NEXT_PUBLIC_APP_URL,
})

export const { signIn, signUp, signOut, useSession } = authClient
