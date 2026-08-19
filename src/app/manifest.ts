import type { MetadataRoute } from "next"

import { SITE_NAME } from "./(marketing)/_config/site"

/**
 * Web app manifest (FT-110). Enables install/add-to-home-screen and provides theme colors. Single
 * language (the default catalog) — the manifest is not locale-negotiated. Colors are the dark-first
 * background/primary tokens rendered to hex (the manifest can't read CSS custom properties).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    description:
      "Automated DXF nesting and material estimation — optimize sheet layouts and generate professional quotation reports.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#2f6fed",
    icons: [{ src: "/icon", sizes: "32x32", type: "image/png" }],
  }
}
