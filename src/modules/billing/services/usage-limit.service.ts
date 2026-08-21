import "server-only"

import { err, ok, type Result } from "@/server/result"

import { PLAN_LIMITS, type PlanTier } from "../config/plans"

/**
 * Usage-limit service (FT-100) — the single decision point for "is this action allowed on the user's
 * plan?". Pure of I/O: it reads the effective plan through the injected {@link PlanPort} and compares a
 * caller-supplied current count against {@link PLAN_LIMITS}. The COUNTING stays in each feature's own
 * service (which owns its repo); this service only owns the plan→limit decision, so it never imports
 * another module's repository (ADR-012). The consuming services depend on it via narrow structural
 * ports (`ProjectQuotaPort`, `RunQuotaPort`, `ReportEntitlementPort`) wired in DI.
 *
 * Every check is never-throwing: `getPlan` fails closed to `FREE`, so an infra blip is restrictive, not
 * a way to bypass a limit.
 */

export type QuotaErrorCode = "QUOTA_EXCEEDED"

/** The plan read this service needs (satisfied by `BillingService.getPlan`). */
export interface PlanPort {
  getPlan(userId: string): Promise<PlanTier>
}

export interface UsageLimitService {
  /** Effective tier — exposed for UI upgrade prompts. */
  getPlan(userId: string): Promise<PlanTier>
  /** Allowed to create another project? `currentCount` = the user's existing non-deleted projects. */
  checkProjectQuota(userId: string, currentCount: number): Promise<Result<void, QuotaErrorCode>>
  /** Allowed to start another nesting run? `currentMonthCount` = runs already started this month. */
  checkRunQuota(userId: string, currentMonthCount: number): Promise<Result<void, QuotaErrorCode>>
  /** Whether the plan may generate PDF reports. */
  canGenerateReports(userId: string): Promise<boolean>
  /** Whether the plan may run ACCURATE true-shape nesting (FT-170). */
  canUseAccurateNesting(userId: string): Promise<boolean>
}

const withinLimit = (limit: number | null, currentCount: number): Result<void, QuotaErrorCode> => {
  if (limit === null) return ok(undefined) // unlimited
  return currentCount >= limit ? err("QUOTA_EXCEEDED") : ok(undefined)
}

export function createUsageLimitService({ plan }: { plan: PlanPort }): UsageLimitService {
  return {
    getPlan(userId) {
      return plan.getPlan(userId)
    },

    async checkProjectQuota(userId, currentCount) {
      const tier = await plan.getPlan(userId)
      return withinLimit(PLAN_LIMITS[tier].maxProjects, currentCount)
    },

    async checkRunQuota(userId, currentMonthCount) {
      const tier = await plan.getPlan(userId)
      return withinLimit(PLAN_LIMITS[tier].maxRunsPerMonth, currentMonthCount)
    },

    async canGenerateReports(userId) {
      const tier = await plan.getPlan(userId)
      return PLAN_LIMITS[tier].reports
    },

    async canUseAccurateNesting(userId) {
      const tier = await plan.getPlan(userId)
      return PLAN_LIMITS[tier].accurateNesting
    },
  }
}
