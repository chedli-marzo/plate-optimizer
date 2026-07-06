import { getTranslations } from "next-intl/server"

import { AuthCard } from "@/modules/auth/components/auth-card"
import { RegisterForm } from "@/modules/auth/components/register-form"

export default async function RegisterPage() {
  const t = await getTranslations("auth")

  return (
    <AuthCard title={t("register.title")} description={t("register.description")}>
      <RegisterForm />
    </AuthCard>
  )
}
