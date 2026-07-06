import { getTranslations } from "next-intl/server"

import { AuthCard } from "@/modules/auth/components/auth-card"
import { ForgotPasswordForm } from "@/modules/auth/components/forgot-password-form"

export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth")

  return (
    <AuthCard title={t("forgotPassword.title")} description={t("forgotPassword.description")}>
      <ForgotPasswordForm />
    </AuthCard>
  )
}
