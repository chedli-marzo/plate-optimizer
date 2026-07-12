import { createAuthClient } from "better-auth/react"

/**
 * Better Auth React client (FT-010 · R3) — **client-safe**, no `server-only`.
 *
 * The only auth import a Client Component may use. Talks to this app's own `/api/auth/*`
 * endpoints **same-origin**: with no `baseURL`, Better Auth uses `window.location.origin`
 * at request time, so requests always go to whatever host served the page. This works
 * across production, preview deployments, custom domains, and local dev without rebuilding
 * the client per hostname — and avoids the cross-origin (CORS) failure that a hardcoded
 * `NEXT_PUBLIC_APP_URL` caused when the app was opened via a deployment-specific URL.
 *
 * (The server still gates which origins may initiate authenticated requests via
 * `trustedOrigins` in `src/server/auth/auth.ts`.)
 *
 * Prefer the named `signIn` / `signUp` / `signOut` / `useSession` exports. `authClient`
 * is exported only for advanced Better Auth APIs not re-exported individually — not as a
 * second way to do the common actions.
 */
export const authClient = createAuthClient()

export const { signIn, signUp, signOut, useSession } = authClient
