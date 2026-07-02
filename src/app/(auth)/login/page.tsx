import { getTranslations } from "next-intl/server"

import { AuthCard } from "@/modules/auth/components/auth-card"
import { LoginForm } from "@/modules/auth/components/login-form"

export default async function LoginPage() {
  const t = await getTranslations("auth")

  return (
    <AuthCard title={t("login.title")} description={t("login.description")}>
      <LoginForm />
    </AuthCard>
  )
}
