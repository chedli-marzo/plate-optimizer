import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/**
 * Marketing layout primitive (FT-110): a centered, max-width, responsively-padded wrapper. Every
 * marketing section uses it so horizontal rhythm is consistent and defined in one place. Server-safe.
 */
export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8", className)}>{children}</div>
  )
}
