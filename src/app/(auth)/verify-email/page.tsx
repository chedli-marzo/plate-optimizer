import { getTranslations } from "next-intl/server"

import { AuthCard } from "@/modules/auth/components/auth-card"
import { ResendVerificationForm } from "@/modules/auth/components/resend-verification-form"
import { AUTH_QUERY } from "@/modules/auth/constants/auth-routes"

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const t = await getTranslations("auth")
  const params = await searchParams
  const email = params[AUTH_QUERY.email] ?? ""

  return (
    <AuthCard title={t("verifyEmail.title")} description={t("verifyEmail.description")}>
      <ResendVerificationForm defaultEmail={email} />
    </AuthCard>
  )
}
