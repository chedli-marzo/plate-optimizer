import "server-only"

import type { Db } from "./types"
import { prisma } from "./prisma"

/**
 * Run a set of data-access calls atomically.
 *
 * The callback receives a transaction-scoped `Db`; pass it to the same repository /
 * data-access functions used outside a transaction (they are curried on `Db`), so
 * there are no duplicated "transactional" repositories. Rolls back if the callback
 * throws.
 *
 *   await withTransaction((tx) => createProject(tx)(input))
 */
export const withTransaction = <T>(fn: (tx: Db) => Promise<T>): Promise<T> =>
  prisma.$transaction((tx) => fn(tx))
