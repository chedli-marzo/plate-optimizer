import type { MetadataRoute } from "next"

import { MARKETING_PUBLIC_PATHS } from "./(marketing)/_config/routes"
import { absoluteUrl } from "./(marketing)/_config/site-url"

/**
 * sitemap.xml (FT-110). Lists every public marketing route (the single source is
 * {@link MARKETING_PUBLIC_PATHS}). The home page gets top priority; the rest a notch lower. No
 * `lastModified` (kept deterministic + build-cacheable — these are evergreen pages).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return MARKETING_PUBLIC_PATHS.map((path) => ({
    url: absoluteUrl(path),
    changeFrequency: "monthly",
    priority: path === "/" ? 1 : 0.7,
  }))
}
