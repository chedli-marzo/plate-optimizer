"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { MailCheck } from "lucide-react"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Form } from "@/components/ui/form"
import { authClient } from "@/lib/auth-client"
import { AUTH_QUERY, AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { authValidators, type ResendVerificationInput } from "@/modules/auth/validators"

import { AuthFormFooter } from "./auth-form-footer"
import { SubmitButton } from "./submit-button"
import { TextField } from "./text-field"

/**
 * Resend-verification form (FT-010 · R7). Mirrors ForgotPasswordForm: non-enumerating —
 * any resolved result shows the same "sent" confirmation; only a thrown (network) error
 * keeps the user on the form. `defaultEmail` prefills from the page's `?email` (UI only,
 * never trusted for a security decision).
 */
export function ResendVerificationForm({ defaultEmail = "" }: { defaultEmail?: string }) {
  const t = useTranslations("auth")
  const [sent, setSent] = useState(false)

  const form = useForm<ResendVerificationInput>({
    resolver: zodResolver(authValidators.resendVerification),
    defaultValues: { email: defaultEmail },
  })

  const onSubmit = async (values: ResendVerificationInput) => {
    try {
      await authClient.sendVerificationEmail({
        email: values.email,
        // Relative callbackURL — same reasoning as RegisterForm (same-origin path stays trusted
        // across previews/custom domains; an absolute origin threw INVALID_CALLBACK_URL).
        callbackURL: `${AUTH_ROUTES.login}?${AUTH_QUERY.verified}=1`,
      })
      setSent(true)
    } catch {
      toast.error(t("errors.generic"))
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 text-center" role="status">
        <MailCheck className="text-primary size-8" aria-hidden />
        <p className="font-medium">{t("verifyEmail.sentTitle")}</p>
        <p className="text-muted-foreground text-sm">{t("verifyEmail.sentDescription")}</p>
      </div>
    )
  }

  return (
    <>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <TextField
            control={form.control}
            name="email"
            type="email"
            label={t("fields.email")}
            autoComplete="email"
          />
          <SubmitButton pending={form.formState.isSubmitting}>
            {t("verifyEmail.submit")}
          </SubmitButton>
        </form>
      </Form>
      <AuthFormFooter prompt="" linkLabel={t("verifyEmail.backToLogin")} href={AUTH_ROUTES.login} />
    </>
  )
}
