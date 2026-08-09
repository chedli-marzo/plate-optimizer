import "server-only"

import { SITE_NAME } from "./site"
import { absoluteUrl, getSiteUrl } from "./site-url"

/**
 * JSON-LD structured-data builders (FT-110, spec §SEO). Server-only (absolute URLs need the origin).
 * Each returns a plain object rendered by `<JsonLd>`. Types follow schema.org; kept minimal and truthful
 * — no fabricated ratings/reviews (those would be misleading rich-result spam).
 */

type Ld = Record<string, unknown>

/** SoftwareApplication — the product itself (landing page). Offers reflect the real Free/Pro model. */
export function softwareApplicationLd(input: {
  name: string
  description: string
  proPrice: number
  currency: string
}): Ld {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: input.name,
    description: input.description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: getSiteUrl(),
    offers: [
      { "@type": "Offer", price: "0", priceCurrency: input.currency, name: "Free" },
      {
        "@type": "Offer",
        price: String(input.proPrice),
        priceCurrency: input.currency,
        name: "Pro",
      },
    ],
  }
}

/** Organization — the publisher (landing page). */
export function organizationLd(): Ld {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: getSiteUrl(),
    logo: absoluteUrl("/icon"),
  }
}

/** BreadcrumbList — for sub-pages, so search engines show the path. `trail` is ordered root → current. */
export function breadcrumbLd(trail: readonly { name: string; path: string }[]): Ld {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }
}

/** FAQPage — the FAQ page, eligible for the FAQ rich result. */
export function faqPageLd(items: readonly { question: string; answer: string }[]): Ld {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  }
}
