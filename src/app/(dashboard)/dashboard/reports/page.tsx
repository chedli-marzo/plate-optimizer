import { FileDown, FileText, Sparkles } from "lucide-react"
import Link from "next/link"
import { getFormatter, getTranslations } from "next-intl/server"

import { buttonVariants } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { PLAN_LIMITS } from "@/modules/billing"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import { requireUser } from "@/server/auth/session"
import { billingService, nestingService } from "@/server/di"

/**
 * Reports index (Phase 2). Lists every completed nesting the user can turn into a PDF — the latest DONE
 * job per owned project, newest first — each linking to the stateless `/api/reports/[jobId]` document
 * (opened in a new tab; the API sets `Content-Disposition: inline`). PDF reports are a Pro feature
 * (FT-100), so a Free user sees an upgrade prompt instead of the download action; the API route enforces
 * the same gate server-side. Server Component inside the `(dashboard)` shell.
 */
export default async function ReportsPage() {
  const { user } = await requireUser()
  const t = await getTranslations("reports")
  const format = await getFormatter()

  const canReports = PLAN_LIMITS[await billingService.getPlan(user.id)].reports
  const result = await nestingService.listCompletedForUser(user.id)
  const rows = result.ok ? result.value : []
  // Phase 2 — nudge the user to set a price when any listed run has no computed cost (no rate saved).
  const anyCostUncomputed = rows.some((row) => row.estimatedCost == null)

  const header = (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold tracking-tight">{t("index.title")}</h1>
      <p className="text-sm text-muted-foreground">{t("index.description")}</p>
    </div>
  )

  if (!result.ok) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-4 py-10 sm:px-6">
        {header}
        <p role="alert" className="text-sm text-destructive">
          {t("errors.generic")}
        </p>
      </main>
    )
  }

  if (rows.length === 0) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-4 py-10 sm:px-6">
        {header}
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileText className="size-5" aria-hidden />
          </span>
          <p className="font-medium">{t("index.empty.title")}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{t("index.empty.description")}</p>
          <Link
            href={PROJECT_ROUTES.list}
            className={buttonVariants({ variant: "default", size: "default" })}
          >
            {t("index.empty.cta")}
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 py-10 sm:px-6">
      {header}

      {!canReports ? (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{t("index.upgradeNote")}</p>
          <Link
            href="/dashboard/billing"
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            <Sparkles aria-hidden />
            {t("index.upgradeCta")}
          </Link>
        </div>
      ) : null}

      {anyCostUncomputed ? (
        <p className="text-sm text-muted-foreground">{t("index.costHint")}</p>
      ) : null}

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("index.table.project")}</TableHead>
              <TableHead>{t("index.table.date")}</TableHead>
              <TableHead className="text-right">{t("index.table.sheets")}</TableHead>
              <TableHead className="text-right">{t("index.table.utilization")}</TableHead>
              <TableHead className="text-right">{t("index.table.cost")}</TableHead>
              <TableHead className="text-right">{t("index.table.action")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.jobId}>
                <TableCell className="font-medium">
                  <Link
                    href={PROJECT_ROUTES.detail(row.projectId)}
                    className="underline-offset-4 hover:underline"
                  >
                    {row.projectName}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {format.dateTime(row.createdAt, { dateStyle: "medium" })}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.sheetsRequired ?? "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.utilization != null
                    ? format.number(row.utilization, {
                        style: "percent",
                        maximumFractionDigits: 1,
                      })
                    : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.estimatedCost != null
                    ? format.number(row.estimatedCost, { maximumFractionDigits: 2 })
                    : t("index.costNotComputed")}
                </TableCell>
                <TableCell className="text-right">
                  {canReports ? (
                    <a
                      href={`/api/reports/${row.jobId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      <FileDown aria-hidden />
                      {t("index.table.open")}
                    </a>
                  ) : (
                    <Link
                      href="/dashboard/billing"
                      className={buttonVariants({ variant: "ghost", size: "sm" })}
                    >
                      {t("index.upgradeCta")}
                    </Link>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </main>
  )
}
