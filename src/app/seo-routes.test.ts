import { describe, expect, it } from "vitest"

import { MARKETING_PUBLIC_PATHS } from "./(marketing)/_config/routes"
import robots from "./robots"
import sitemap from "./sitemap"

/**
 * SEO route-handler tests (FT-110). `sitemap.ts`/`robots.ts` produce absolute URLs from the configured
 * origin (localhost default under test — `SITE_URL` is unset in the vitest env). Guards that the sitemap
 * covers every public marketing route and that robots allows crawl while blocking the app + API.
 */

describe("sitemap", () => {
  const entries = sitemap()

  it("lists every public marketing route", () => {
    expect(entries.map((e) => new URL(e.url).pathname)).toEqual(
      MARKETING_PUBLIC_PATHS.map((p) => (p === "/" ? "/" : p)),
    )
  })

  it("uses absolute URLs", () => {
    for (const entry of entries) {
      expect(entry.url).toMatch(/^https?:\/\//)
    }
  })

  it("gives the home page top priority", () => {
    const home = entries.find((e) => new URL(e.url).pathname === "/")
    expect(home?.priority).toBe(1)
  })
})

describe("robots", () => {
  const result = robots()

  it("allows crawling the public site", () => {
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules
    expect(rules?.allow).toBe("/")
  })

  it("blocks the authenticated app and API", () => {
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules
    const disallow = rules?.disallow
    const list = Array.isArray(disallow) ? disallow : disallow ? [disallow] : []
    expect(list).toContain("/dashboard/")
    expect(list).toContain("/api/")
  })

  it("points at the sitemap", () => {
    expect(String(result.sitemap)).toMatch(/\/sitemap\.xml$/)
  })
})
