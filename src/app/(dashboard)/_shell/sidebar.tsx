"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"

import { isNavItemActive, NAV_ITEMS } from "./nav-items"

/**
 * Persistent left navigation (FT-090 redesign). Client — active state is derived from `usePathname`.
 * Renders the shared `nav` config: icon + label, active/hover states, keyboard-focusable links.
 * `collapsed` (desktop icon-rail) hides labels and centers icons; a disabled item (Reports) is
 * non-interactive with a muted "soon" badge. `onNavigate` lets the mobile drawer close on selection.
 * Purely navigational — no business logic.
 */
export function Sidebar({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean
  onNavigate?: () => void
}) {
  const t = useTranslations("nav")
  const pathname = usePathname()

  return (
    <nav aria-label={t("primary")} className="flex flex-1 flex-col gap-1 p-3">
      {NAV_ITEMS.map((item) => {
        const active = isNavItemActive(item, pathname)
        const Icon = item.icon
        const label = t(item.labelKey)

        const content = (
          <>
            <Icon className="size-4 shrink-0" aria-hidden />
            {!collapsed && <span className="truncate">{label}</span>}
            {!collapsed && item.disabled && (
              <span className="ml-auto rounded-full bg-muted px-1.5 py-0.5 text-[0.625rem] font-medium text-muted-foreground">
                {t("soon")}
              </span>
            )}
          </>
        )

        const base = cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          collapsed && "justify-center px-0",
        )

        if (item.disabled) {
          return (
            <span
              key={item.labelKey}
              aria-disabled
              title={collapsed ? label : undefined}
              className={cn(base, "cursor-not-allowed text-sidebar-foreground/40")}
            >
              {content}
            </span>
          )
        }

        return (
          <Link
            key={item.labelKey}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={collapsed ? label : undefined}
            className={cn(
              base,
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
            )}
          >
            {content}
          </Link>
        )
      })}
    </nav>
  )
}
