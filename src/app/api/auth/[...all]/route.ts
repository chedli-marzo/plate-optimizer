import { toNextJsHandler } from "better-auth/next-js"

import { auth } from "@/server/auth/auth"

/**
 * Better Auth HTTP surface (FT-010 · R2) — all auth endpoints under `/api/auth/*`
 * (sign-up/in/out, get-session, verification, reset). Node runtime (Next 16 default);
 * do NOT force edge — auth touches Prisma/pg.
 *
 * The route only delegates to Better Auth (no business logic). Route protection is
 * server-side (R3 `requireUser`), never here or in `proxy.ts` (CVE-2025-29927).
 */
export const { GET, POST } = toNextJsHandler(auth)
