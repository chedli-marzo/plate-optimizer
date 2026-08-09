import "server-only"

import { env } from "@/config/env"

/**
 * Absolute site origin for canonical URLs, OpenGraph/Twitter image URLs, the sitemap, and JSON-LD `url`s
 * (FT-110). Server-only (reads `env`) — imported by metadata/sitemap/JSON-LD, never by a client leaf.
 *
 * Resolution order: an explicitly configured `SITE_URL` wins; otherwise the Vercel-injected production
 * origin; otherwise the localhost default. Trailing slash stripped so callers can safely append paths.
 */
export function getSiteUrl(): string {
  const trim = (url: string): string => url.replace(/\/+$/, "")

  if (env.SITE_URL && env.SITE_URL !== "http://localhost:3000") return trim(env.SITE_URL)
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${trim(env.VERCEL_PROJECT_PRODUCTION_URL)}`
  return trim(env.SITE_URL)
}

/** Absolute URL for a site-relative path (e.g. `absoluteUrl("/pricing")`). */
export function absoluteUrl(path: string): string {
  const base = getSiteUrl()
  return path === "/" ? base : `${base}${path.startsWith("/") ? path : `/${path}`}`
}
