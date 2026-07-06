import { getTranslations } from "next-intl/server"

import { AuthCard } from "@/modules/auth/components/auth-card"
import { LoginForm } from "@/modules/auth/components/login-form"
import { VerifiedBanner } from "@/modules/auth/components/verified-banner"
import { AUTH_QUERY } from "@/modules/auth/constants/auth-routes"
import { toSafeInternalPath } from "@/modules/auth/safe-redirect"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const t = await getTranslations("auth")
  const params = await searchParams
  const justVerified = params[AUTH_QUERY.verified] != null
  // Validate the post-login destination server-side; the client receives only a safe value.
  const next = toSafeInternalPath(params[AUTH_QUERY.next]) ?? undefined

  return (
    <AuthCard title={t("login.title")} description={t("login.description")}>
      {justVerified ? <VerifiedBanner /> : null}
      <LoginForm next={next} />
    </AuthCard>
  )
}
