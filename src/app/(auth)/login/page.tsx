import { getTranslations } from "next-intl/server"

import { AuthCard } from "@/modules/auth/components/auth-card"
import { LoginForm } from "@/modules/auth/components/login-form"
import { VerifiedBanner } from "@/modules/auth/components/verified-banner"
import { AUTH_QUERY } from "@/modules/auth/constants/auth-routes"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const t = await getTranslations("auth")
  const params = await searchParams
  const justVerified = params[AUTH_QUERY.verified] != null

  return (
    <AuthCard title={t("login.title")} description={t("login.description")}>
      {justVerified ? <VerifiedBanner /> : null}
      <LoginForm />
    </AuthCard>
  )
}
