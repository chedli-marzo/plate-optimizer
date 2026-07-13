import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

import { Container } from "./container"

/**
 * Marketing section wrapper (FT-110) — consistent vertical rhythm + an optional anchor id (used by the
 * header "Features" link). Wraps its content in the shared {@link Container}. Server-safe.
 */
export function Section({
  id,
  className,
  children,
}: {
  id?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={cn("scroll-mt-20 py-16 sm:py-24", className)}>
      <Container>{children}</Container>
    </section>
  )
}

/**
 * Section heading block — optional eyebrow, an `<h2>`, and an optional subtitle. Centered by default;
 * `align="start"` left-aligns for two-column sections.
 */
export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  align = "center",
  as: Heading = "h2",
}: {
  eyebrow?: string
  title: string
  subtitle?: string
  align?: "center" | "start"
  /** Heading level — `h2` by default; pass `h1` when this is a dedicated page's primary heading. */
  as?: "h1" | "h2"
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl",
      )}
    >
      {eyebrow && (
        <span className="text-sm font-semibold tracking-wide text-primary uppercase">
          {eyebrow}
        </span>
      )}
      <Heading className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {title}
      </Heading>
      {subtitle && <p className="text-lg text-muted-foreground text-pretty">{subtitle}</p>}
    </div>
  )
}
