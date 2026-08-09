import type { MetadataRoute } from "next"

import { absoluteUrl } from "./(marketing)/_config/site-url"

/**
 * robots.txt (FT-110). Allow crawling of public marketing pages; keep the authenticated app + API out
 * of the index. Points crawlers at the sitemap.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/dashboard/", "/api/"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  }
}
