import {
  CreditCard,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Settings,
  type LucideIcon,
} from "lucide-react"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"

/**
 * App-shell navigation config (FT-090 redesign). App-layer (not `shared`): it references module route
 * constants, which the `shared` leaf must not import (ADR-012 boundaries). `labelKey` is relative to
 * the `nav` i18n namespace. `disabled` items are shown muted with a "soon" badge — Reports has no index
 * route yet (reports are per-project); it is kept in the nav for parity with the target design without
 * inventing routing.
 */
export interface NavItem {
  readonly href: string
  readonly labelKey: string
  readonly icon: LucideIcon
  readonly disabled?: boolean
  /** Exact-match only (e.g. Dashboard) so it isn't marked active on every nested route. */
  readonly exact?: boolean
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: AUTH_ROUTES.dashboard, labelKey: "dashboard", icon: LayoutDashboard, exact: true },
  { href: PROJECT_ROUTES.list, labelKey: "projects", icon: FolderKanban },
  { href: "#", labelKey: "reports", icon: FileText, disabled: true },
  { href: "/dashboard/billing", labelKey: "billing", icon: CreditCard },
  { href: AUTH_ROUTES.settings, labelKey: "settings", icon: Settings },
]

/** True when `pathname` should mark `item` active. Exact items match only their own path; others match
 * any nested path (so a project detail page keeps "Projects" highlighted). */
export const isNavItemActive = (item: NavItem, pathname: string): boolean => {
  if (item.disabled) return false
  if (item.exact) return pathname === item.href
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}
