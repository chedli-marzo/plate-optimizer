import { ChevronDown } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/**
 * A titled content card with an optional icon, description, right-aligned action, and — when
 * `collapsible` — a native `<details>`/`<summary>` disclosure (FT-090 redesign). The collapsible path
 * uses no client JavaScript: it is a Server Component, and the browser owns the open/close state, so a
 * page can mark sections collapsed-by-default (`defaultOpen={false}`) without hydration cost.
 *
 * Generic + presentational (lives in `shared`): it knows nothing about the domain. `title` is a string
 * so it can render as a real heading (`headingLevel`, default h2) for document outline + a11y.
 */
export function SectionCard({
  title,
  description,
  icon: Icon,
  action,
  children,
  collapsible = false,
  defaultOpen = true,
  headingLevel: Heading = "h2",
  className,
}: {
  title: string
  description?: string
  icon?: LucideIcon
  action?: ReactNode
  children: ReactNode
  collapsible?: boolean
  defaultOpen?: boolean
  headingLevel?: "h2" | "h3"
  className?: string
}) {
  const heading = (
    <div className="flex min-w-0 items-center gap-3">
      {Icon && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
        <Heading className="truncate font-heading text-base leading-snug font-medium">
          {title}
        </Heading>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
    </div>
  )

  if (collapsible) {
    return (
      <Card
        className={cn("group gap-0 py-0", className)}
        {...(defaultOpen ? { "data-open": "" } : {})}
      >
        <details open={defaultOpen} className="group/details">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            {heading}
            <div className="ml-auto flex items-center gap-2">
              {action}
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/details:rotate-180"
                aria-hidden
              />
            </div>
          </summary>
          <div className="flex flex-col gap-4 border-t border-border px-4 pt-4 pb-4">
            {children}
          </div>
        </details>
      </Card>
    )
  }

  return (
    <Card className={cn("gap-4 px-4", className)}>
      <div className="flex items-start gap-3">
        {heading}
        {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </Card>
  )
}
