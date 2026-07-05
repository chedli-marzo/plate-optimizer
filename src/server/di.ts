import "server-only"

import { createId } from "@paralleldrive/cuid2"

import { bindProjectRepository } from "@/modules/projects/repositories/project.repository"
import {
  createProjectService,
  type ProjectService,
} from "@/modules/projects/services/project.service"
import { bindUploadedFileRepository } from "@/modules/uploads/repositories/uploaded-file.repository"
import { createUploadService, type UploadService } from "@/modules/uploads/services/upload.service"
import { env } from "@/config/env"
import { auth } from "@/server/auth/auth"
import {
  type AuthProfileGateway,
  createProfileService,
  type ProfileService,
} from "@/server/auth/profile.service"
import { prisma } from "@/server/db"
import { createStorageService, type StorageService } from "@/server/storage"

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

/**
 * Real {@link StorageService}: the driver chosen by `env.STORAGE_DRIVER` (`r2`/`s3` in production,
 * `fs` locally). The S3 SDK stays isolated inside the S3-compatible driver (architecture §10, R10).
 */
export const storageService: StorageService = createStorageService(env)

/**
 * Real {@link UploadService}: the file repository + storage + the project service (as the
 * ownership/advance port). `newId` is an app-side cuid so the storage key can embed the row id
 * before insert; upload limits come from the validated env at this call site (R3).
 */
export const uploadService: UploadService = createUploadService({
  repo: bindUploadedFileRepository(prisma),
  storage: storageService,
  projects: projectService,
  newId: createId,
  limits: { maxBytes: env.MAX_UPLOAD_BYTES, maxFiles: env.MAX_UPLOAD_FILES },
})
