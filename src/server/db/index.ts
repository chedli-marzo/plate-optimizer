import "server-only"

import { checkConnection } from "./health"
import { prisma } from "./prisma"

// Infra primitives for repositories and services.
export type { Db } from "./types"
export type { DbError, DbErrorCode } from "./errors"
// Schema-derived enum/model types — the sanctioned seam so callers never import the
// restricted `@/generated/prisma` path directly (ADR-012). Type-only, erased at build.
export type {
  ProjectStatus,
  FileStatus,
  DetectedEntityType,
  RotationMode,
  PricingMode,
  NestingMode,
  NestingJobStatus,
  PreferredUnits,
  Plan,
  SubscriptionStatus,
} from "@/generated/prisma/enums"
export type {
  Project,
  UploadedFile,
  DetectedPart,
  ConfirmedPart,
  NestingParameters,
  NestingJob,
  Sheet,
  SheetStock,
  UserPreferences,
  Subscription,
} from "@/generated/prisma/client"
// The Prisma namespace (type-only) — repositories need `Prisma.InputJsonValue` to write `Json`
// columns without reaching past the seam into `@/generated/prisma` (ADR-012).
export type { Prisma } from "@/generated/prisma/client"
export { dbError, fromPrismaError } from "./errors"
// Result is shared server infra (also used by the email layer); re-exported here so
// existing `@/server/db` importers keep working.
export { type Result, ok, err, isOk, match, map } from "../result"
export { prisma } from "./prisma"
export { withTransaction } from "./transaction"

/**
 * Health check bound to the live client — the platform health route calls this so it
 * never imports the Prisma client directly.
 */
export const checkDatabaseConnection = checkConnection(prisma)
