import { cn } from "@/lib/utils"

import { SITE_NAME } from "../_config/site"

/**
 * Brand wordmark (FT-110). Inline SVG "nesting" motif (parts packed on a sheet) in the primary token +
 * the site name. Server-safe, no external asset (so it renders instantly, themes with the palette, and
 * needs no favicon round-trip). `withText={false}` yields just the mark (used in tight spots / OG image).
 */
export function MarketingLogo({
  className,
  withText = true,
}: {
  className?: string
  withText?: boolean
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-heading text-base font-semibold tracking-tight",
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-6 text-primary"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <rect
          x="1.5"
          y="1.5"
          width="21"
          height="21"
          rx="4"
          className="stroke-current"
          strokeWidth="1.5"
        />
        <rect x="5" y="5" width="6" height="6" rx="1" className="fill-current" />
        <rect x="13" y="5" width="6" height="4" rx="1" className="fill-current opacity-70" />
        <rect x="13" y="11" width="6" height="8" rx="1" className="fill-current opacity-45" />
        <rect x="5" y="13" width="6" height="6" rx="1" className="fill-current opacity-70" />
      </svg>
      {withText && <span>{SITE_NAME}</span>}
    </span>
  )
}
