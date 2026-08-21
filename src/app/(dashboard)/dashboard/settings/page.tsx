import Link from "next/link"
import { getTranslations } from "next-intl/server"

import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { ThemeToggle } from "@/components/theme-toggle"
import { ChangeEmailForm } from "@/modules/auth/components/change-email-form"
import { ChangePasswordForm } from "@/modules/auth/components/change-password-form"
import { UpdateNameForm } from "@/modules/auth/components/update-name-form"
import { StockLibrary } from "@/modules/nesting/components/stock-library"
import { DEFAULT_USER_PREFERENCES } from "@/modules/preferences"
import { PreferencesForm } from "@/modules/preferences/components/preferences-form"
import { requireUser } from "@/server/auth/session"
import { billingService, preferencesService, sheetStockService } from "@/server/di"

import {
  changeEmailAction,
  changePasswordAction,
  updateNameAction,
  updatePreferencesAction,
} from "./actions"
import { createStockAction, removeStockAction, updateStockAction } from "./stock-actions"

/**
 * Settings (FT-010 · R9, extended FT-090). Server component: guarded by `requireUser` and reads the
 * current account values from the **server session** — never client state. Each concern is its own
 * card: account operations (name/password/email), appearance + language (the existing client
 * switchers, surfaced here for the first time), and the DB-backed cutting/unit preferences.
 *
 * A preferences read fault falls back to `DEFAULT_USER_PREFERENCES` (the form is always populated) —
 * settings must never 500 on a preferences infra blip.
 */
export default async function SettingsPage() {
  const { user } = await requireUser()
  const t = await getTranslations("settings")

  const prefsResult = await preferencesService.get(user.id)
  const preferences = prefsResult.ok ? prefsResult.value : DEFAULT_USER_PREFERENCES

  const stockResult = await sheetStockService.list(user.id)
  const stock = stockResult.ok ? stockResult.value : []

  const tStock = await getTranslations("stock")

  const tBilling = await getTranslations("billing")
  const plan = await billingService.getPlan(user.id)
  const planName = plan === "PRO" ? tBilling("pro.name") : tBilling("free.name")

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("description")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("name.title")}</CardTitle>
          <CardDescription>{t("name.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <UpdateNameForm currentName={user.name} action={updateNameAction} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("password.title")}</CardTitle>
          <CardDescription>{t("password.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm action={changePasswordAction} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("email.title")}</CardTitle>
          <CardDescription>{t("email.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ChangeEmailForm currentEmail={user.email} action={changeEmailAction} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("billing.title")}</CardTitle>
          <CardDescription>{t("billing.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm">
            <span className="text-muted-foreground">{t("billing.currentPlan")}</span>{" "}
            <span className="font-medium">{planName}</span>
          </p>
          <Link
            href="/dashboard/billing"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {t("billing.manage")}
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("appearance.title")}</CardTitle>
          <CardDescription>{t("appearance.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium">{t("appearance.theme")}</span>
            <ThemeToggle />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium">{t("appearance.language")}</span>
            <LocaleSwitcher />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("preferences.title")}</CardTitle>
          <CardDescription>{t("preferences.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <PreferencesForm defaultValues={preferences} action={updatePreferencesAction} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{tStock("library.title")}</CardTitle>
          <CardDescription>{tStock("library.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <StockLibrary
            stock={stock}
            createAction={createStockAction}
            updateAction={updateStockAction}
            deleteAction={removeStockAction}
          />
        </CardContent>
      </Card>
    </main>
  )
}
