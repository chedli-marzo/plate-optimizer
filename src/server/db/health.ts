import { type Result, err, ok } from "../result"
import type { Db } from "./types"
import { type DbError, fromPrismaError } from "./errors"

/**
 * Liveness ping for the database connection (infrastructure, not domain).
 *
 * A raw `SELECT 1` — deliberately never a domain model, so it stays valid across
 * every future schema migration. Returns `ok` when the DB is reachable, a
 * `CONNECTION`/`UNKNOWN` `DbError` otherwise. Curried on `db` like every data-access
 * function, so it also works against a transaction client.
 */
export const checkConnection = (db: Db) => async (): Promise<Result<void, DbError>> => {
  try {
    await db.$queryRaw`SELECT 1`
    return ok(undefined)
  } catch (error) {
    return err(fromPrismaError(error))
  }
}
