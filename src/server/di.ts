import "server-only"

import { createId } from "@paralleldrive/cuid2"

import {
  createNestingParametersService,
  createNestingService,
  type NestingParametersService,
  type NestingService,
  rectanglePackingStrategy,
} from "@/modules/nesting"
import { createPreferencesService, type PreferencesService } from "@/modules/preferences"
import { bindUserPreferencesRepository } from "@/modules/preferences/repositories/user-preferences.repository"
import { createReportService, renderReportPdf, type ReportService } from "@/modules/reports"
import { bindNestingJobRepository } from "@/modules/nesting/repositories/nesting-job.repository"
import { bindNestingParametersRepository } from "@/modules/nesting/repositories/nesting-parameters.repository"
import { bindSheetRepository } from "@/modules/nesting/repositories/sheet.repository"
import { detectParts } from "@/modules/parts/detection/detect-parts"
import { bindConfirmedPartRepository } from "@/modules/parts/repositories/confirmed-part.repository"
import { bindDetectedPartRepository } from "@/modules/parts/repositories/detected-part.repository"
import { createParseService, type ParseService } from "@/modules/parts/services/parse.service"
import { bindProjectRepository } from "@/modules/projects/repositories/project.repository"
import {
  createProjectService,
  type ProjectService,
} from "@/modules/projects/services/project.service"
import {
  bindUploadedFileRepository,
  setStatus as bindFileStatus,
} from "@/modules/uploads/repositories/uploaded-file.repository"
import { createUploadService, type UploadService } from "@/modules/uploads/services/upload.service"
import { env } from "@/config/env"
import { auth } from "@/server/auth/auth"
import {
  type AuthProfileGateway,
  createProfileService,
  type ProfileService,
} from "@/server/auth/profile.service"
import { prisma, withTransaction } from "@/server/db"
import { createDxfParser } from "@/server/dxf"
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

/** Shared uploaded-file repository — the ownership/status seam both upload + parse use. */
const uploadedFileRepository = bindUploadedFileRepository(prisma)

/**
 * Real {@link UploadService}: the file repository + storage + the project service (as the
 * ownership/advance port). `newId` is an app-side cuid so the storage key can embed the row id
 * before insert; upload limits come from the validated env at this call site (R3).
 */
export const uploadService: UploadService = createUploadService({
  repo: uploadedFileRepository,
  storage: storageService,
  projects: projectService,
  newId: createId,
  limits: { maxBytes: env.MAX_UPLOAD_BYTES, maxFiles: env.MAX_UPLOAD_FILES },
})

/**
 * Real {@link ParseService} (FT-040 · R4) — the workflow owner + only part-writer. This is the first
 * (and only) `createDxfParser` call site: R2 shipped the port/adapter but deferred wiring to here,
 * where the env caps are injected. `detect` is `detectParts` pre-configured with `DXF_CIRCLE_SEGMENTS`
 * (the pure module never reads env). The uploaded-file repo (unscoped read + parse lock + status
 * writer) and `projectService` are passed as the structural cross-module ports; `bindDetected` +
 * `bindFileStatus` are the curried writers `ParseService` composes into its own `withTransaction`.
 */
export const parseService: ParseService = createParseService({
  files: uploadedFileRepository,
  storage: storageService,
  detected: bindDetectedPartRepository(prisma),
  confirmed: bindConfirmedPartRepository(prisma),
  projects: projectService,
  dxfParser: createDxfParser({
    maxEntities: env.MAX_DXF_ENTITIES,
    maxVertices: env.MAX_ENTITY_VERTICES,
  }),
  detect: (geometry) => detectParts(geometry, { circleSegments: env.DXF_CIRCLE_SEGMENTS }),
  bindDetected: bindDetectedPartRepository,
  bindFileStatus,
  withTransaction,
})

/**
 * Real {@link NestingParametersService} (FT-050 · R2) — the per-project sheet/constraints config
 * service. Reuses the `projectService` singleton as the ownership port (it structurally satisfies the
 * service's `ProjectAccessPort`). No transaction/status writer to inject — saving parameters is a
 * single-row upsert that never advances `Project.status`.
 */
export const nestingParametersService: NestingParametersService = createNestingParametersService({
  repo: bindNestingParametersRepository(prisma),
  projects: projectService,
})

/**
 * Real {@link NestingService} (FT-060 · R3) — the nesting **workflow owner** and only writer of
 * `NestingJob`/`Sheet`. The job/sheet repos are bound to the `prisma` singleton for reads and passed as
 * binders (`bindJobs`/`bindSheets`) so the service can re-bind them to its own `withTransaction` for the
 * atomic persist (the `ParseService` pattern). `parts` is the confirmed-part repo satisfying the local
 * `ConfirmedPartsPort` (a `ConfirmedPartView` is structurally a `ConfirmedPartRow`); `parameters` reuses
 * the sibling `nestingParametersService` (always resolves — defaults when unsaved); `projects` is the
 * ownership + status-advance port. `strategy` is the pure FAST packer (swap in ACCURATE here later);
 * `now` is the injected clock (`RunSnapshot.generatedAt`), and `maxParts` is the env work cap.
 */
export const nestingService: NestingService = createNestingService({
  jobs: bindNestingJobRepository(prisma),
  bindJobs: bindNestingJobRepository,
  sheets: bindSheetRepository(prisma),
  bindSheets: bindSheetRepository,
  parts: bindConfirmedPartRepository(prisma),
  parameters: nestingParametersService,
  projects: projectService,
  strategy: rectanglePackingStrategy,
  now: () => new Date(),
  maxParts: env.MAX_NESTING_PARTS,
  withTransaction,
})

/**
 * Real {@link ReportService} (FT-080 · R2) — on-demand PDF generation. `jobs` reuses `nestingService`
 * (its `getJob` structurally satisfies the `NestingJobPort` — a `NestingResult` is a `ReportSource`);
 * `projects` reuses `projectService` for the report header + filename. `render` is the R1 engine
 * boundary (`renderReportPdf`), the only injection that knows about `@react-pdf/renderer`. Stateless —
 * no writer/transaction to inject.
 */
export const reportService: ReportService = createReportService({
  jobs: nestingService,
  projects: projectService,
  render: renderReportPdf,
})

/**
 * Real {@link PreferencesService} (FT-090) — per-user preferences over the single `UserPreferences`
 * row. Only the repository (bound to the `prisma` singleton) is injected: there is no ownership port
 * (the session user is always the owner), no transaction, and no status writer — saving preferences is
 * a single-row upsert.
 */
export const preferencesService: PreferencesService = createPreferencesService({
  repo: bindUserPreferencesRepository(prisma),
})
