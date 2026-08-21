import "server-only"

import { createId } from "@paralleldrive/cuid2"
import Stripe from "stripe"

import {
  createBillingService,
  createUsageLimitService,
  type BillingService,
  type UsageLimitService,
} from "@/modules/billing"
import { bindSubscriptionRepository } from "@/modules/billing/repositories/subscription.repository"
import { createStripeGateway } from "@/modules/billing/stripe-adapter"
import {
  ACCURATE_ALGORITHM_VERSION,
  ALGORITHM_VERSION,
  createNestingParametersService,
  createNestingService,
  type NestingParametersService,
  type NestingService,
  polygonNestingStrategy,
  rectanglePackingStrategy,
} from "@/modules/nesting"
import { createPreferencesService, type PreferencesService } from "@/modules/preferences"
import { bindUserPreferencesRepository } from "@/modules/preferences/repositories/user-preferences.repository"
import {
  createSheetStockService,
  type SheetStockService,
} from "@/modules/nesting/services/sheet-stock.service"
import { bindSheetStockRepository } from "@/modules/nesting/repositories/sheet-stock.repository"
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
 * Real {@link BillingService} (FT-100 · ADR-003) — subscriptions + the Stripe seam. The `stripe` SDK is
 * isolated behind {@link createStripeGateway}: this is the only place the client is constructed (no
 * `apiVersion` — the SDK's bundled default) and the only place the secret key / webhook secret / Pro
 * price id are read. The mirror repo is bound to the `prisma` singleton.
 */
export const billingService: BillingService = createBillingService({
  repo: bindSubscriptionRepository(prisma),
  stripe: createStripeGateway({
    client: new Stripe(env.STRIPE_SECRET_KEY),
    priceProId: env.STRIPE_PRICE_PRO,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
  }),
})

/**
 * Real {@link UsageLimitService} (FT-100) — the plan→limit decision point. Reads the effective plan from
 * {@link billingService}; the per-feature counts are supplied by each consuming service. Injected into
 * `ProjectService` / `NestingService` / `ReportService` below as their structural quota/entitlement
 * ports, so no feature module imports `billing`.
 */
export const usageLimitService: UsageLimitService = createUsageLimitService({
  plan: billingService,
})

/**
 * Real {@link ProjectService}: the repository bound to the Prisma singleton, a live clock, and the
 * FT-100 project-quota port (the billing `UsageLimitService`). `now` is injected (not read inside the
 * service) so unit tests stay deterministic.
 */
export const projectService: ProjectService = createProjectService({
  repo: bindProjectRepository(prisma),
  now: () => new Date(),
  usageLimits: usageLimitService,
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
  detect: (geometry) =>
    detectParts(geometry, {
      circleSegments: env.DXF_CIRCLE_SEGMENTS,
      loopTolerance: env.LOOP_TOLERANCE,
      maxVerticesPerEntity: env.MAX_TESSELLATED_VERTICES_PER_ENTITY,
      maxVerticesPerDrawing: env.MAX_TESSELLATED_VERTICES_PER_DRAWING,
    }),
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
  // FT-170 — the packer + version + work cap per mode. FAST = bbox skyline; ACCURATE = true-shape raster
  // (heavier, so a lower part cap). The run selects one by the requested `mode` (default FAST).
  modes: {
    FAST: {
      strategy: rectanglePackingStrategy,
      algorithmVersion: ALGORITHM_VERSION,
      maxParts: env.MAX_NESTING_PARTS,
    },
    ACCURATE: {
      strategy: polygonNestingStrategy,
      algorithmVersion: ACCURATE_ALGORITHM_VERSION,
      maxParts: env.MAX_ACCURATE_PARTS,
    },
  },
  now: () => new Date(),
  withTransaction,
  usageLimits: usageLimitService,
  // FT-160 — active stock formats for multi-format selection (adapter over the repo; `SheetStockView`
  // structurally satisfies `StockFormatRow`, `DbError` satisfies `{ code }`).
  stock: {
    listActive: (userId: string) => bindSheetStockRepository(prisma).listActiveByUser({ userId }),
  },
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
  parameters: nestingParametersService,
  render: renderReportPdf,
  entitlements: usageLimitService,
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

/**
 * FT-160 — the user-owned stock-format library. Like preferences: no ownership port (the session user
 * is always the owner; the repo scopes single-row ops by `{ id, userId }`), no transaction. The engine
 * (R3) reads active formats through this service's `listActive`.
 */
export const sheetStockService: SheetStockService = createSheetStockService({
  repo: bindSheetStockRepository(prisma),
})
