import Link from "next/link"
import { getTranslations } from "next-intl/server"

import { Button } from "@/components/ui/button"
import { AuthCard } from "@/modules/auth/components/auth-card"
import { ResetPasswordForm } from "@/modules/auth/components/reset-password-form"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

/**
 * Reset-password page (FT-010 · R6). Better Auth's `/api/auth/reset-password/:token`
 * callback redirects here with `?token=VALID` or `?error=INVALID_TOKEN`. A missing or
 * errored token renders the invalid-link state; a valid token renders the form.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>
}) {
  const t = await getTranslations("auth")
  const { token, error } = await searchParams

  if (error || !token) {
    return (
      <AuthCard
        title={t("resetPassword.invalidTitle")}
        description={t("resetPassword.invalidDescription")}
      >
        <Button asChild className="w-full">
          <Link href={AUTH_ROUTES.forgotPassword}>{t("resetPassword.requestNew")}</Link>
        </Button>
      </AuthCard>
    )
  }

  return (
    <AuthCard title={t("resetPassword.title")} description={t("resetPassword.description")}>
      <ResetPasswordForm token={token} />
    </AuthCard>
  )
}
