/**
 * Client-safe marketing brand constants (FT-110). No `server-only` / `env` import, so client leaves
 * (mobile nav, footer social links, tracked CTAs) may import it. Non-translatable brand facts only —
 * user-facing copy lives in the `marketing` i18n namespace. The absolute site origin (which needs env)
 * is in the server-only `site-url.ts`.
 */

/** Brand name — a proper noun, intentionally not translated. */
export const SITE_NAME = "Plate Optimizer"

/** Contact + social links shown in the footer. `#` placeholders are replaced when the accounts exist;
 * kept as anchors (not omitted) so the footer layout is stable and the intent is documented. */
export const SOCIAL_LINKS = {
  contactEmail: "hello@plateoptimizer.com",
  linkedin: "https://www.linkedin.com/company/plate-optimizer",
  github: "https://github.com/plate-optimizer",
} as const

/**
 * SEO keywords (spec §SEO). Reused by the landing metadata. Kept in code (not i18n) because they target
 * an English-language search index — the same terms regardless of the UI locale.
 */
export const SEO_KEYWORDS: readonly string[] = [
  "DXF nesting software",
  "Sheet nesting",
  "Laser cutting software",
  "Material utilization",
  "Manufacturing estimation",
  "CNC nesting",
  "Sheet layout optimization",
  "DXF optimizer",
  "Nesting software",
  "Fabrication quoting",
]
