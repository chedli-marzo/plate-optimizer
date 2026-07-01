import Link from "next/link"
import { getTranslations } from "next-intl/server"

import { Button } from "@/components/ui/button"

/**
 * Custom 404 (FT-000 · R6).
 *
 * Rendered for unmatched routes and on `notFound()`. Localized and themed; no
 * `metadata` export (unsupported here — titles come from the root layout).
 */
export default async function NotFound() {
  const t = await getTranslations("notFound")

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
      <div className="space-y-2">
        <p className="text-muted-foreground font-mono text-sm">404</p>
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground max-w-md text-sm">{t("description")}</p>
      </div>
      <Button asChild>
        <Link href="/">{t("backHome")}</Link>
      </Button>
    </main>
  )
}
