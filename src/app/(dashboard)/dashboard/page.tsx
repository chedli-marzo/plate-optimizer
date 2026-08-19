import { ArrowRight, FolderKanban, Settings } from "lucide-react"
import Link from "next/link"
import { getTranslations } from "next-intl/server"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import { requireUser } from "@/server/auth/session"

/**
 * Dashboard landing (FT-010 · R8, redesigned FT-090). Server Component rendered inside the app shell:
 * a welcome header (name from the **server session**, never client state) plus entry cards to the main
 * areas. Access is enforced by the `(dashboard)` layout; `requireUser` here is a redundant guard for
 * any direct render path. Sign-out now lives in the shell's account menu, not on this page.
 */
export default async function DashboardPage() {
  const { user } = await requireUser()
  const t = await getTranslations("dashboard")

  const cards = [
    {
      href: PROJECT_ROUTES.list,
      icon: FolderKanban,
      title: t("cards.projects.title"),
      description: t("cards.projects.description"),
    },
    {
      href: AUTH_ROUTES.settings,
      icon: Settings,
      title: t("cards.settings.title"),
      description: t("cards.settings.description"),
    },
  ]

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-4 py-10 sm:px-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title", { name: user.name })}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map((card) => {
          const Icon = card.icon
          return (
            <Link
              key={card.href}
              href={card.href}
              className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card className="h-full transition-colors group-hover:border-primary/40">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <CardTitle className="flex-1">{card.title}</CardTitle>
                    <ArrowRight
                      className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  <CardDescription>{card.description}</CardDescription>
                </CardContent>
              </Card>
            </Link>
          )
        })}
      </div>
    </main>
  )
}
