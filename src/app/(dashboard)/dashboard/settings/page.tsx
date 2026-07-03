import { getTranslations } from "next-intl/server"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChangeEmailForm } from "@/modules/auth/components/change-email-form"
import { ChangePasswordForm } from "@/modules/auth/components/change-password-form"
import { UpdateNameForm } from "@/modules/auth/components/update-name-form"
import { requireUser } from "@/server/auth/session"

import { changeEmailAction, changePasswordAction, updateNameAction } from "./actions"

/**
 * Account settings (FT-010 · R9). Server component: guarded by `requireUser` (redundant with the
 * `(dashboard)` layout guard for any direct render path) and reads the current values from the
 * **server session** — never client state. Each account operation is its own card + form.
 */
export default async function SettingsPage() {
  const { user } = await requireUser()
  const t = await getTranslations("settings")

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
    </main>
  )
}
