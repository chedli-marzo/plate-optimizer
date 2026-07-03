"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Form } from "@/components/ui/form"
import { signIn } from "@/lib/auth-client"
import { AUTH_QUERY, AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { mapAuthError } from "@/modules/auth/map-auth-error"
import { authValidators, type LoginInput } from "@/modules/auth/validators"

import { AuthFormFooter } from "./auth-form-footer"
import { PasswordField } from "./password-field"
import { SubmitButton } from "./submit-button"
import { TextField } from "./text-field"

/**
 * `next` is a **server-validated** internal path (via `toSafeInternalPath` on the login page).
 * The client never re-validates or transforms it — it only navigates there on success.
 */
export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations("auth")
  const router = useRouter()
  const [serverError, setServerError] = useState<string | null>(null)
  // When set, the account exists but is unverified — offer a resend link for this email.
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)

  const form = useForm<LoginInput>({
    resolver: zodResolver(authValidators.login),
    defaultValues: { email: "", password: "" },
  })

  const onSubmit = async (values: LoginInput) => {
    setServerError(null)
    setUnverifiedEmail(null)
    try {
      const { error } = await signIn.email({
        email: values.email,
        password: values.password,
      })
      if (error) {
        setServerError(t(mapAuthError(error)))
        if (error.code === "EMAIL_NOT_VERIFIED") setUnverifiedEmail(values.email)
        return
      }
      // Re-fetch session-aware Server Components, then leave the auth page behind — returning
      // to the intended destination when one was provided.
      router.refresh()
      router.replace(next ?? AUTH_ROUTES.dashboard)
    } catch {
      toast.error(t("errors.generic"))
    }
  }

  return (
    <>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError ? (
            <div role="alert" className="text-destructive space-y-1 text-sm">
              <p>{serverError}</p>
              {unverifiedEmail ? (
                <Link
                  href={`${AUTH_ROUTES.verifyEmail}?${AUTH_QUERY.email}=${encodeURIComponent(unverifiedEmail)}`}
                  className="font-medium underline underline-offset-4"
                >
                  {t("verifyEmail.resendLink")}
                </Link>
              ) : null}
            </div>
          ) : null}
          <TextField
            control={form.control}
            name="email"
            type="email"
            label={t("fields.email")}
            autoComplete="email"
          />
          <PasswordField
            control={form.control}
            name="password"
            label={t("fields.password")}
            autoComplete="current-password"
          />
          <div className="text-right">
            <Link
              href={AUTH_ROUTES.forgotPassword}
              className="text-muted-foreground text-sm underline-offset-4 hover:underline"
            >
              {t("login.forgot")}
            </Link>
          </div>
          <SubmitButton pending={form.formState.isSubmitting}>{t("login.submit")}</SubmitButton>
        </form>
      </Form>
      <AuthFormFooter
        prompt={t("login.noAccount")}
        linkLabel={t("login.signUp")}
        href={AUTH_ROUTES.register}
      />
    </>
  )
}
