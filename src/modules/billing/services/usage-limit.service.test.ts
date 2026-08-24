import { beforeEach, describe, expect, it, vi } from "vitest"

import { createUsageLimitService } from "./usage-limit.service"

/**
 * FT-100. Plan→limit decisions over PLAN_LIMITS (Free = 3 projects / 10 runs / no reports; Pro =
 * unlimited + reports). The count is caller-supplied; this service only compares it to the tier cap.
 */
const makePlan = () => ({ getPlan: vi.fn() })
let plan: ReturnType<typeof makePlan>

beforeEach(() => {
  plan = makePlan()
})

const svc = () => createUsageLimitService({ plan })

describe("checkProjectQuota", () => {
  it("blocks a Free user at the cap (3) and allows below it", async () => {
    plan.getPlan.mockResolvedValue("FREE")
    expect((await svc().checkProjectQuota("u", 2)).ok).toBe(true)
    const atCap = await svc().checkProjectQuota("u", 3)
    expect(atCap.ok).toBe(false)
    if (!atCap.ok) expect(atCap.error).toBe("QUOTA_EXCEEDED")
  })

  it("never blocks a Pro user (unlimited)", async () => {
    plan.getPlan.mockResolvedValue("PRO")
    expect((await svc().checkProjectQuota("u", 9999)).ok).toBe(true)
  })
})

describe("checkRunQuota", () => {
  it("blocks a Free user at 10 runs and allows below", async () => {
    plan.getPlan.mockResolvedValue("FREE")
    expect((await svc().checkRunQuota("u", 9)).ok).toBe(true)
    expect((await svc().checkRunQuota("u", 10)).ok).toBe(false)
  })

  it("never blocks a Pro user", async () => {
    plan.getPlan.mockResolvedValue("PRO")
    expect((await svc().checkRunQuota("u", 100)).ok).toBe(true)
  })
})

describe("canGenerateReports", () => {
  it("is false for Free, true for Pro", async () => {
    plan.getPlan.mockResolvedValue("FREE")
    expect(await svc().canGenerateReports("u")).toBe(false)
    plan.getPlan.mockResolvedValue("PRO")
    expect(await svc().canGenerateReports("u")).toBe(true)
  })
})

describe("canUseAccurateNesting", () => {
  it("is false for Free, true for Pro (FT-170)", async () => {
    plan.getPlan.mockResolvedValue("FREE")
    expect(await svc().canUseAccurateNesting("u")).toBe(false)
    plan.getPlan.mockResolvedValue("PRO")
    expect(await svc().canUseAccurateNesting("u")).toBe(true)
  })
})
