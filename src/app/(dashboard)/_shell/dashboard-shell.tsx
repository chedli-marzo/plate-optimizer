"use client"

import { useState } from "react"
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react"
import { useTranslations } from "next-intl"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { AppHeader } from "./app-header"
import { Sidebar } from "./sidebar"

/**
 * Application shell (FT-090 redesign). The single chrome for every `(dashboard)` route: a fixed desktop
 * sidebar (collapsible to an icon rail), a sticky header, and the page content. On mobile the sidebar
 * becomes an overlay drawer opened from the header.
 *
 * Client (it owns the collapse + drawer UI state), but `children` are still server-rendered pages
 * passed straight through — no page becomes a client component. It wraps content in a plain scroll
 * container, **not** a `<main>`, so each page keeps its own `<main>` (no nested landmark). No business
 * logic; `user` is read from the server session in the layout and passed in.
 */
export function DashboardShell({
  user,
  children,
}: {
  user: { name: string; email: string; image?: string | null }
  children: ReactNode
}) {
  const t = useTranslations("nav")
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const brand = (
    <div className="flex h-14 items-center gap-2 border-b border-sidebar-border px-4">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
        P
      </span>
      {!collapsed && <span className="truncate font-semibold tracking-tight">{t("appName")}</span>}
    </div>
  )

  return (
    <div className="flex min-h-svh bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 md:flex",
          collapsed ? "w-16" : "w-60",
        )}
      >
        {brand}
        <Sidebar collapsed={collapsed} />
        <div className="border-t border-sidebar-border p-3">
          <Button
            variant="ghost"
            size={collapsed ? "icon" : "sm"}
            className={cn("text-sidebar-foreground/70", !collapsed && "w-full justify-start")}
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4" aria-hidden />
            ) : (
              <>
                <PanelLeftClose className="size-4" aria-hidden />
                {t("collapseSidebar")}
              </>
            )}
          </Button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label={t("closeMenu")}
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
            <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
              <div className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
                  P
                </span>
                <span className="font-semibold tracking-tight">{t("appName")}</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(false)}
                aria-label={t("closeMenu")}
              >
                <X className="size-5" aria-hidden />
              </Button>
            </div>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      {/* Content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader user={user} onOpenMenu={() => setMobileOpen(true)} />
        <div className="flex-1">{children}</div>
      </div>
    </div>
  )
}
