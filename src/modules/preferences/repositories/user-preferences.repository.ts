import {
  type Db,
  type DbError,
  err,
  fromPrismaError,
  ok,
  type Result,
  type UserPreferences,
} from "@/server/db"

import type { UserPreferencesValues } from "../constants/default-preferences"

/**
 * User-preferences data access (FT-090) — the one row per user (ADR-012). Same discipline as the
 * `NestingParameters` repository: one query per function, `fromPrismaError` mapping, never throws,
 * never starts its own transaction, curried on `Db`. Every column is a scalar so `toView` is a
 * near-identity map; there is a single unique row per user (`@unique(userId)`), so `upsert` — not
 * `create` + `update` — is the write.
 *
 * Ownership is the session user itself (resolved by the action, never from client input); this repo is
 * user-scoped only.
 */

export interface UserPreferencesView {
  readonly id: string
  readonly userId: string
  readonly defaultKerf: number
  readonly defaultMinSpacing: number
  readonly defaultEdgeMargin: number
  readonly units: UserPreferences["units"]
  readonly createdAt: Date
  readonly updatedAt: Date
}

const toView = (row: UserPreferences): UserPreferencesView => ({
  id: row.id,
  userId: row.userId,
  defaultKerf: row.defaultKerf,
  defaultMinSpacing: row.defaultMinSpacing,
  defaultEdgeMargin: row.defaultEdgeMargin,
  units: row.units,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})

export const findByUser =
  (db: Db) =>
  async (input: { userId: string }): Promise<Result<UserPreferencesView | null, DbError>> => {
    try {
      const row = await db.userPreferences.findUnique({ where: { userId: input.userId } })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const upsert =
  (db: Db) =>
  async (input: {
    userId: string
    data: UserPreferencesValues
  }): Promise<Result<UserPreferencesView, DbError>> => {
    try {
      const row = await db.userPreferences.upsert({
        where: { userId: input.userId },
        create: { userId: input.userId, ...input.data },
        update: input.data,
      })
      return ok(toView(row))
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

// ─── Port ────────────────────────────────────────────────────────────────────

export interface UserPreferencesRepository {
  findByUser(input: { userId: string }): Promise<Result<UserPreferencesView | null, DbError>>
  upsert(input: {
    userId: string
    data: UserPreferencesValues
  }): Promise<Result<UserPreferencesView, DbError>>
}

export const bindUserPreferencesRepository = (db: Db): UserPreferencesRepository => ({
  findByUser: findByUser(db),
  upsert: upsert(db),
})
