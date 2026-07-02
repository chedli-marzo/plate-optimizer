import "server-only"

import { checkConnection } from "./health"
import { prisma } from "./prisma"

// Infra primitives for repositories and services.
export type { Db } from "./types"
export type { DbError, DbErrorCode } from "./errors"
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
