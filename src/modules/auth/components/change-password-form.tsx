"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"

import { Form } from "@/components/ui/form"
import { authValidators, type ChangePasswordInput } from "@/modules/auth/validators"

import { PasswordField } from "./password-field"
import { SubmitButton } from "./submit-button"

/**
 * Change-password form (FT-010 · R9). Client-side RHF + the shared `changePassword` validator;
 * the mutation runs through a **Server Action** passed in as `action` (keeps this module
 * component decoupled from the app layer). A successful change revokes all _other_ sessions
 * server-side; the current session survives, so the form just clears and confirms — no redirect.
 */
export type ChangePasswordActionResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string }

export function ChangePasswordForm({
  action,
}: {
  action: (input: ChangePasswordInput) => Promise<ChangePasswordActionResult>
}) {
  const t = useTranslations("settings")
  // Server-returned error keys are relative to the `auth` namespace (shared error map).
  const tAuth = useTranslations("auth")
  const [serverError, setServerError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(authValidators.changePassword),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  })

  const onSubmit = async (values: ChangePasswordInput) => {
    setServerError(null)
    setSaved(false)
    const result = await action(values)
    if (!result.ok) {
      setServerError(tAuth(result.error))
      return
    }
    form.reset({ currentPassword: "", newPassword: "", confirmPassword: "" })
    setSaved(true)
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError ? (
          <p role="alert" className="text-destructive text-sm">
            {serverError}
          </p>
        ) : null}
        {saved ? (
          <p role="status" aria-live="polite" className="text-success text-sm">
            {t("password.success")}
          </p>
        ) : null}
        <PasswordField
          control={form.control}
          name="currentPassword"
          label={t("password.currentLabel")}
          autoComplete="current-password"
        />
        <PasswordField
          control={form.control}
          name="newPassword"
          label={t("password.newLabel")}
          autoComplete="new-password"
        />
        <PasswordField
          control={form.control}
          name="confirmPassword"
          label={t("password.confirmLabel")}
          autoComplete="new-password"
        />
        <SubmitButton pending={form.formState.isSubmitting}>{t("password.submit")}</SubmitButton>
      </form>
    </Form>
  )
}
