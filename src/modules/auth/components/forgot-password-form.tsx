"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { MailCheck } from "lucide-react"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Form } from "@/components/ui/form"
import { authClient } from "@/lib/auth-client"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { authValidators, type ForgotPasswordInput } from "@/modules/auth/validators"

import { AuthFormFooter } from "./auth-form-footer"
import { SubmitButton } from "./submit-button"
import { TextField } from "./text-field"

export function ForgotPasswordForm() {
  const t = useTranslations("auth")
  const [sent, setSent] = useState(false)

  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(authValidators.forgotPassword),
    defaultValues: { email: "" },
  })

  const onSubmit = async (values: ForgotPasswordInput) => {
    try {
      // Ignore the {error} result — always show the same confirmation (non-enumerating).
      // Only a thrown error (network) keeps the user on the form to retry.
      await authClient.requestPasswordReset({
        email: values.email,
        // Relative redirectTo — same-origin path stays trusted across previews/custom domains;
        // an absolute origin would be rejected as an untrusted origin off the canonical host.
        redirectTo: AUTH_ROUTES.resetPassword,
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
        <p className="font-medium">{t("forgotPassword.sentTitle")}</p>
        <p className="text-muted-foreground text-sm">{t("forgotPassword.sentDescription")}</p>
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
            {t("forgotPassword.submit")}
          </SubmitButton>
        </form>
      </Form>
      <AuthFormFooter
        prompt=""
        linkLabel={t("forgotPassword.backToLogin")}
        href={AUTH_ROUTES.login}
      />
    </>
  )
}
