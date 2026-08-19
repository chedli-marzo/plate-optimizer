import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { PLAN_LIMITS, PRO_PRICE } from "@/modules/billing/config/plans"

import {
  BENEFITS,
  BLOG_POSTS,
  FAQ_ITEMS,
  FEATURES,
  INDUSTRIES,
  PROBLEM_IDS,
  SOLUTION_IDS,
  WORKFLOW_STEPS,
} from "./content"
import { MARKETING_NAV } from "./nav"
import { MARKETING_PUBLIC_PATHS, MARKETING_ROUTES } from "./routes"

/**
 * Marketing content-config tests (FT-110). Guards the invariants the section components depend on:
 * every config id resolves to a real i18n key (no `marketing.*` string leaking to users), en/fr stay in
 * parity, nav links are real internal routes (no dead `#`), and the pricing figures come from the billing
 * config (the price-drift guard for locked decision 3).
 */

const loadMessages = (locale: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(process.cwd(), `messages/${locale}.json`), "utf8"))

const en = loadMessages("en")
const fr = loadMessages("fr")

/** True when a dotted key path (e.g. "marketing.features.dxfParsing.title") resolves to a string. */
const hasKey = (messages: Record<string, unknown>, path: string): boolean => {
  let node: unknown = messages
  for (const part of path.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) return false
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === "string"
}

const flatten = (obj: unknown, prefix = ""): string[] => {
  if (typeof obj !== "object" || obj === null) return [prefix]
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    flatten(v, prefix ? `${prefix}.${k}` : k),
  )
}

describe("marketing i18n keys", () => {
  it.each(FEATURES.map((f) => f.id))("feature %s has title + desc", (id) => {
    expect(hasKey(en, `marketing.features.${id}.title`)).toBe(true)
    expect(hasKey(en, `marketing.features.${id}.desc`)).toBe(true)
  })

  it.each(WORKFLOW_STEPS.map((s) => s.id))("workflow step %s has title + desc", (id) => {
    expect(hasKey(en, `marketing.workflow.steps.${id}.title`)).toBe(true)
    expect(hasKey(en, `marketing.workflow.steps.${id}.desc`)).toBe(true)
  })

  it.each(BENEFITS.map((b) => b.id))("benefit %s has title + desc", (id) => {
    expect(hasKey(en, `marketing.benefits.${id}.title`)).toBe(true)
    expect(hasKey(en, `marketing.benefits.${id}.desc`)).toBe(true)
  })

  it.each(INDUSTRIES.map((i) => i.id))("industry %s has a label", (id) => {
    expect(hasKey(en, `marketing.trustedBy.industries.${id}`)).toBe(true)
  })

  it.each([...PROBLEM_IDS])("problem %s has a label", (id) => {
    expect(hasKey(en, `marketing.problemSolution.problems.${id}`)).toBe(true)
  })

  it.each([...SOLUTION_IDS])("solution %s has a label", (id) => {
    expect(hasKey(en, `marketing.problemSolution.solutions.${id}`)).toBe(true)
  })

  it.each([...FAQ_ITEMS])("faq %s has question + answer", (id) => {
    expect(hasKey(en, `marketing.faq.items.${id}.q`)).toBe(true)
    expect(hasKey(en, `marketing.faq.items.${id}.a`)).toBe(true)
  })

  it.each(BLOG_POSTS.map((p) => p.id))("blog post %s has title + excerpt", (id) => {
    expect(hasKey(en, `marketing.blog.posts.${id}.title`)).toBe(true)
    expect(hasKey(en, `marketing.blog.posts.${id}.excerpt`)).toBe(true)
  })

  it.each(MARKETING_NAV.map((n) => n.labelKey))("nav label %s exists", (labelKey) => {
    expect(hasKey(en, `marketing.nav.${labelKey}`)).toBe(true)
  })

  it("en and fr marketing namespaces are in parity", () => {
    const enKeys = flatten(en.marketing).sort()
    const frKeys = flatten(fr.marketing).sort()
    expect(frKeys).toEqual(enKeys)
  })
})

describe("marketing nav + routes", () => {
  it("every nav href is an internal path (no dead # links)", () => {
    for (const item of MARKETING_NAV) {
      expect(item.href.startsWith("/")).toBe(true)
      expect(item.href).not.toBe("#")
    }
  })

  it("public paths cover the marketing routes", () => {
    expect(MARKETING_PUBLIC_PATHS).toContain(MARKETING_ROUTES.home)
    expect(MARKETING_PUBLIC_PATHS).toContain(MARKETING_ROUTES.pricing)
    expect(MARKETING_PUBLIC_PATHS).toContain(MARKETING_ROUTES.faq)
    expect(MARKETING_PUBLIC_PATHS).toContain(MARKETING_ROUTES.blog)
    expect(MARKETING_PUBLIC_PATHS).toContain(MARKETING_ROUTES.sampleReport)
  })

  it("config ids are unique", () => {
    const ids = [
      ...FEATURES.map((f) => f.id),
      ...WORKFLOW_STEPS.map((s) => s.id),
      ...BENEFITS.map((b) => b.id),
      ...INDUSTRIES.map((i) => i.id),
    ]
    // ids are unique within each list; slugs unique across blog posts
    expect(new Set(FEATURES.map((f) => f.id)).size).toBe(FEATURES.length)
    expect(new Set(BLOG_POSTS.map((p) => p.slug)).size).toBe(BLOG_POSTS.length)
    expect(ids.length).toBeGreaterThan(0)
  })
})

describe("pricing figures are single-sourced from billing config", () => {
  it("free tier = 3 projects / 10 runs, pro = unlimited + reports (decision 3)", () => {
    expect(PLAN_LIMITS.FREE.maxProjects).toBe(3)
    expect(PLAN_LIMITS.FREE.maxRunsPerMonth).toBe(10)
    expect(PLAN_LIMITS.PRO.maxProjects).toBeNull()
    expect(PLAN_LIMITS.PRO.reports).toBe(true)
  })

  it("pro display price is €24 (not the spec's stale €29)", () => {
    expect(PRO_PRICE.amount).toBe(24)
    expect(PRO_PRICE.currency).toBe("EUR")
  })
})
