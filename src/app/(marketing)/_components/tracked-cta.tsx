"use client"

import { track } from "@vercel/analytics"
import Link from "next/link"

import { Button } from "@/components/ui/button"

/**
 * Conversion CTA with click tracking (FT-110, decision 2). A thin client leaf so the surrounding sections
 * stay Server Components: renders the same `Button asChild` + `Link` as a plain CTA, and fires a named
 * Vercel Analytics event on click (no PII — just the event name). In dev/without the script, `track` is a
 * no-op. `event` is a stable slug (e.g. "hero_start") used to compare CTA performance.
 */
export function TrackedCta({
  href,
  event,
  children,
  variant = "default",
  className,
}: {
  href: string
  event: string
  children: React.ReactNode
  variant?: "default" | "outline"
  className?: string
}) {
  return (
    <Button asChild variant={variant} className={className}>
      <Link href={href} onClick={() => track(event)}>
        {children}
      </Link>
    </Button>
  )
}
