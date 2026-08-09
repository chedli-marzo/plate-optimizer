import { Analytics } from "@vercel/analytics/next"
import type { ReactNode } from "react"

import { MarketingFooter } from "./_components/marketing-footer"
import { MarketingHeader } from "./_components/marketing-header"

/**
 * Marketing route-group layout (FT-110). Wraps the public pages (`/`, `/pricing`, `/faq`, `/blog`,
 * `/sample-report`) in the marketing header + footer. NOT auth-guarded and NOT the dashboard shell —
 * these pages are fully static and public. The single `<main>` landmark lives here so every marketing
 * page contributes exactly one. The theme/intl providers come from the root layout.
 */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <MarketingHeader />
      <main className="flex-1">{children}</main>
      <MarketingFooter />
      <Analytics />
    </div>
  )
}
