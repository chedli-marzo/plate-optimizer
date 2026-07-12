import Link from "next/link"
import { getTranslations } from "next-intl/server"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LogoutButton } from "@/modules/auth/components/logout-button"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import { requireUser } from "@/server/auth/session"

/**
 * Placeholder protected landing (FT-010 · R8). The real dashboard is FT-020; this only proves
 * the guard works and shows **authenticated user information retrieved from the server
 * session** (never client state). Access is enforced by the `(dashboard)` layout; calling
 * `requireUser` here is also a redundant guard for any direct render path.
 */
export default async function DashboardPage() {
  const { user } = await requireUser()
  const t = await getTranslations("dashboard")

  return (
    <main className="mx-auto flex min-h-svh max-w-2xl flex-col justify-center gap-6 p-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("title", { name: user.name })}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">{t("signedInAs", { email: user.email })}</p>
          <div className="flex items-center gap-4">
            <Link
              href={PROJECT_ROUTES.list}
              className="text-sm font-medium underline underline-offset-4"
            >
              {t("projectsLink")}
            </Link>
            <Link
              href={AUTH_ROUTES.settings}
              className="text-sm font-medium underline underline-offset-4"
            >
              {t("settingsLink")}
            </Link>
            <LogoutButton />
          </div>
        </CardContent>
      </Card>
    </main>
  )
}
