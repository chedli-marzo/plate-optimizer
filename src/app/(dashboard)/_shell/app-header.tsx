"use client"

import { ChevronRight, Menu, Search } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { ThemeToggle } from "@/components/theme-toggle"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"

import { UserMenu } from "./user-menu"

interface Crumb {
  readonly label: string
  readonly href?: string
}

/**
 * Route-derived breadcrumb (FT-090 redesign). Kept intentionally shallow: it names the *section*, not
 * page data — the project name is the page's own hero H1, so a project detail page shows
 * `Projects / Project` rather than threading the fetched name into this client header. Segment labels
 * come from the `nav` namespace.
 */
const buildCrumbs = (pathname: string, t: (key: string) => string): Crumb[] => {
  const crumbs: Crumb[] = [{ label: t("dashboard"), href: AUTH_ROUTES.dashboard }]
  const segments = pathname.split("/").filter(Boolean) // e.g. ["dashboard","projects","<id>"]

  if (segments.includes("projects")) {
    crumbs.push({ label: t("projects"), href: PROJECT_ROUTES.list })
    const afterProjects = segments[segments.indexOf("projects") + 1]
    if (afterProjects) crumbs.push({ label: t("project") })
  } else if (segments.includes("settings")) {
    crumbs.push({ label: t("settings") })
  }
  return crumbs
}

/**
 * Sticky top bar (FT-090 redesign). Left: a mobile menu button (opens the drawer) + breadcrumb. Right:
 * a disabled search placeholder (future), theme + language switchers (mounted for the first time in a
 * real shell), and the account menu. Deliberately quiet so it never competes with page content.
 */
export function AppHeader({
  user,
  onOpenMenu,
}: {
  user: { name: string; email: string; image?: string | null }
  onOpenMenu: () => void
}) {
  const t = useTranslations("nav")
  const pathname = usePathname()
  const crumbs = buildCrumbs(pathname, t)

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/80 px-3 backdrop-blur-sm sm:px-4">
      <div className="flex min-w-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={onOpenMenu}
          aria-label={t("openMenu")}
        >
          <Menu className="size-5" aria-hidden />
        </Button>
        <nav aria-label={t("breadcrumb")} className="flex min-w-0 items-center gap-1 text-sm">
          {crumbs.map((crumb, i) => (
            <span key={i} className="flex min-w-0 items-center gap-1">
              {i > 0 && (
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              {crumb.href && i < crumbs.length - 1 ? (
                <Link
                  href={crumb.href}
                  className="truncate text-muted-foreground transition-colors hover:text-foreground"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  className="truncate font-medium"
                  aria-current={i === crumbs.length - 1 ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              )}
            </span>
          ))}
        </nav>
      </div>

      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="icon"
          className="hidden text-muted-foreground sm:inline-flex"
          aria-label={t("search")}
          disabled
        >
          <Search className="size-5" aria-hidden />
        </Button>
        <ThemeToggle />
        <LocaleSwitcher />
        <UserMenu user={user} />
      </div>
    </header>
  )
}
