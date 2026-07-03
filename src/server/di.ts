import "server-only"

import { auth } from "@/server/auth/auth"
import {
  type AuthProfileGateway,
  createProfileService,
  type ProfileService,
} from "@/server/auth/profile.service"

/**
 * Composition root (ADR-012) — wires feature services to their real infrastructure. Application
 * code imports the wired singletons here; tests build services directly with mocked dependencies
 * (e.g. `createProfileService({ auth: mockGateway })`), so this file is never imported in tests.
 *
 * `server-only` keeps the concrete providers (Better Auth, Prisma) out of any client bundle.
 */

/** Real {@link AuthProfileGateway}: a thin pass-through to Better Auth's server API. */
const authProfileGateway: AuthProfileGateway = {
  updateUser: ({ name, headers }) =>
    auth.api.updateUser({ body: { name }, headers }).then(() => {}),
  changePassword: ({ currentPassword, newPassword, revokeOtherSessions, headers }) =>
    auth.api
      .changePassword({ body: { currentPassword, newPassword, revokeOtherSessions }, headers })
      .then(() => {}),
  changeEmail: ({ newEmail, headers }) =>
    auth.api.changeEmail({ body: { newEmail }, headers }).then(() => {}),
}

export const profileService: ProfileService = createProfileService({ auth: authProfileGateway })
