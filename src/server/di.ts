import "server-only"

import { bindProjectRepository } from "@/modules/projects/repositories/project.repository"
import {
  createProjectService,
  type ProjectService,
} from "@/modules/projects/services/project.service"
import { auth } from "@/server/auth/auth"
import {
  type AuthProfileGateway,
  createProfileService,
  type ProfileService,
} from "@/server/auth/profile.service"
import { prisma } from "@/server/db"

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

/**
 * Real {@link ProjectService}: the repository bound to the Prisma singleton, plus a live
 * clock. `now` is injected (not read inside the service) so unit tests stay deterministic.
 */
export const projectService: ProjectService = createProjectService({
  repo: bindProjectRepository(prisma),
  now: () => new Date(),
})
