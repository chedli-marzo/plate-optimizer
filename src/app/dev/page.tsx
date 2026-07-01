import { notFound } from "next/navigation"

import { env } from "@/config/env"

import { ComponentGallery } from "./component-gallery"

// Local dev only — hidden (404) in production.
export default function DevGalleryPage() {
  if (env.NODE_ENV === "production") {
    notFound()
  }

  return <ComponentGallery />
}
