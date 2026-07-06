"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Form } from "@/components/ui/form"
import { authClient } from "@/lib/auth-client"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { mapAuthError } from "@/modules/auth/map-auth-error"
import { authValidators, type ResetPasswordInput } from "@/modules/auth/validators"

import { PasswordField } from "./password-field"
import { SubmitButton } from "./submit-button"

/**
 * Set-a-new-password form (FT-010 · R6). The `token` is passed in from the page's URL,
 * used once for the in-flight request, and never persisted elsewhere.
 */
export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("auth")
  const router = useRouter()
  const [serverError, setServerError] = useState<string | null>(null)

  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(authValidators.resetPassword),
    defaultValues: { password: "", confirmPassword: "" },
  })

  const onSubmit = async (values: ResetPasswordInput) => {
    setServerError(null)
    try {
      const { error } = await authClient.resetPassword({ newPassword: values.password, token })
      if (error) {
        setServerError(t(mapAuthError(error)))
        return
      }
      toast.success(t("resetPassword.success"))
      router.replace(AUTH_ROUTES.login)
    } catch {
      toast.error(t("errors.generic"))
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError ? (
          <p role="alert" className="text-destructive text-sm">
            {serverError}
          </p>
        ) : null}
        <PasswordField
          control={form.control}
          name="password"
          label={t("fields.password")}
          autoComplete="new-password"
        />
        <PasswordField
          control={form.control}
          name="confirmPassword"
          label={t("fields.confirmPassword")}
          autoComplete="new-password"
        />
        <SubmitButton pending={form.formState.isSubmitting}>
          {t("resetPassword.submit")}
        </SubmitButton>
      </form>
    </Form>
  )
}
