import {
  type Db,
  type DbError,
  err,
  fromPrismaError,
  ok,
  type Plan,
  type Result,
  type Subscription,
  type SubscriptionStatus,
} from "@/server/db"

/**
 * Subscription data access (FT-100) — the one billing-mirror row per user (ADR-012). Same discipline as
 * the other repositories: one query per function, `fromPrismaError` mapping, never throws, never starts
 * a transaction, curried on `Db`. Two lookups (`byUser` for our own reads, `byCustomerId` for webhook
 * linkage) + an idempotent `upsertByUser` (the mirror is last-write-wins from Stripe).
 */

export interface SubscriptionView {
  readonly id: string
  readonly userId: string
  readonly stripeCustomerId: string
  readonly stripeSubscriptionId: string | null
  readonly plan: Plan
  readonly status: SubscriptionStatus
  readonly currentPeriodEnd: Date | null
  readonly cancelAtPeriodEnd: boolean
}

/** The mirrored fields a webhook / checkout writes (everything but the id + userId key + timestamps). */
export interface SubscriptionWriteData {
  readonly stripeCustomerId: string
  readonly stripeSubscriptionId: string | null
  readonly plan: Plan
  readonly status: SubscriptionStatus
  readonly currentPeriodEnd: Date | null
  readonly cancelAtPeriodEnd: boolean
}

const toView = (row: Subscription): SubscriptionView => ({
  id: row.id,
  userId: row.userId,
  stripeCustomerId: row.stripeCustomerId,
  stripeSubscriptionId: row.stripeSubscriptionId,
  plan: row.plan,
  status: row.status,
  currentPeriodEnd: row.currentPeriodEnd,
  cancelAtPeriodEnd: row.cancelAtPeriodEnd,
})

export const findByUser =
  (db: Db) =>
  async (input: { userId: string }): Promise<Result<SubscriptionView | null, DbError>> => {
    try {
      const row = await db.subscription.findUnique({ where: { userId: input.userId } })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const findByCustomerId =
  (db: Db) =>
  async (input: {
    stripeCustomerId: string
  }): Promise<Result<SubscriptionView | null, DbError>> => {
    try {
      const row = await db.subscription.findUnique({
        where: { stripeCustomerId: input.stripeCustomerId },
      })
      return ok(row ? toView(row) : null)
    } catch (error) {
      return err(fromPrismaError(error))
    }
  }

export const upsertByUser =
  (db: Db) =>
  async (input: {
    userId: string
    data: SubscriptionWriteData
  }): Promise<Result<SubscriptionView, DbError>> => {
    try {
      const row = await db.subscription.upsert({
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

export interface SubscriptionRepository {
  findByUser(input: { userId: string }): Promise<Result<SubscriptionView | null, DbError>>
  findByCustomerId(input: {
    stripeCustomerId: string
  }): Promise<Result<SubscriptionView | null, DbError>>
  upsertByUser(input: {
    userId: string
    data: SubscriptionWriteData
  }): Promise<Result<SubscriptionView, DbError>>
}

export const bindSubscriptionRepository = (db: Db): SubscriptionRepository => ({
  findByUser: findByUser(db),
  findByCustomerId: findByCustomerId(db),
  upsertByUser: upsertByUser(db),
})
