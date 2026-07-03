import "server-only"

import { APIError } from "better-auth"

import { err, ok, type Result } from "@/server/result"

/**
 * Profile service (FT-010 · R9) — the authenticated user managing their own account.
 *
 * Auth-owned tables (`user`/`session`/`account`/`verification`) are written **only** through
 * Better Auth's server API (ADR-012 exception): a raw Prisma write would bypass password
 * hashing, session revocation, and email re-verification. This service is the business layer;
 * Better Auth is confined behind the {@link AuthProfileGateway} port, injected via a factory so
 * it stays framework-independent (no `next/headers`) and trivially testable with a mock.
 *
 * Every method returns a {@link Result} — Better Auth's thrown `APIError` is caught at this edge
 * and normalized to a `code`, mirroring the repository "catch throw → Result" rule. Truly
 * unexpected throws propagate to the caller (the Server Action logs them, never leaks detail).
 */

/** Normalized failure: a Better Auth error `code` when available (mapped to i18n by the action). */
export type ProfileError = { readonly code?: string }

/**
 * The port isolating Better Auth's server API. Methods receive the request `Headers` (a web
 * standard, not a Next type) so Better Auth can resolve the session; they **throw** on failure —
 * the service normalizes. The real adapter lives in `src/server/di.ts`.
 */
export interface AuthProfileGateway {
  updateUser(input: { name: string; headers: Headers }): Promise<void>
}

export interface ProfileService {
  updateName(input: { name: string; headers: Headers }): Promise<Result<void, ProfileError>>
}

export function createProfileService({ auth }: { auth: AuthProfileGateway }): ProfileService {
  return {
    async updateName({ name, headers }) {
      try {
        await auth.updateUser({ name, headers })
        return ok(undefined)
      } catch (error) {
        if (error instanceof APIError) return err({ code: error.body?.code })
        throw error
      }
    },
  }
}
