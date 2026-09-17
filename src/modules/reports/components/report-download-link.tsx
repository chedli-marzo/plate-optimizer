"use client"

import { useRouter } from "next/navigation"
import type { ReactNode } from "react"

/**
 * The report download link (FT-080, amended 2026-09-17). Generation happens in the new tab the browser
 * opens for `href`, and it advances the project `NESTED → REPORT_READY` server-side — so this tab's
 * Server Component is stale the moment the PDF exists. A one-shot `focus` listener (armed on click,
 * fired when the user comes back from the PDF tab) refreshes it, which is also the earliest moment the
 * refreshed status is worth anything to look at. Refreshing on click instead would race the generation.
 */
export function ReportDownloadLink({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: ReactNode
}) {
  const router = useRouter()

  const refreshOnReturn = (): void => {
    window.addEventListener("focus", () => router.refresh(), { once: true })
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={refreshOnReturn}
    >
      {children}
    </a>
  )
}
