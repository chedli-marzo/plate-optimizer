"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"

import { Form } from "@/components/ui/form"
import { authValidators, type ChangeEmailInput } from "@/modules/auth/validators"

import { SubmitButton } from "./submit-button"
import { TextField } from "./text-field"

/**
 * Change-email form (FT-010 · R9). The `currentEmail` binds the shared validator's "must differ"
 * rule; the mutation runs through a **Server Action** passed in as `action`. A successful request
 * does **not** change the email yet — Better Auth sends a verification link to the new address,
 * and the current one stays active until it's confirmed. The form reflects that pending state.
 */
export type ChangeEmailActionResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string }

export function ChangeEmailForm({
  currentEmail,
  action,
}: {
  currentEmail: string
  action: (input: ChangeEmailInput) => Promise<ChangeEmailActionResult>
}) {
  const t = useTranslations("settings")
  // Server-returned error keys are relative to the `auth` namespace (shared error map).
  const tAuth = useTranslations("auth")
  const [serverError, setServerError] = useState<string | null>(null)
  const [requested, setRequested] = useState(false)

  const form = useForm<ChangeEmailInput>({
    resolver: zodResolver(authValidators.changeEmail(currentEmail)),
    defaultValues: { newEmail: "" },
  })

  const onSubmit = async (values: ChangeEmailInput) => {
    setServerError(null)
    setRequested(false)
    const result = await action(values)
    if (!result.ok) {
      setServerError(tAuth(result.error))
      return
    }
    form.reset({ newEmail: "" })
    setRequested(true)
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <p className="text-muted-foreground text-sm">
          {t("email.current", { email: currentEmail })}
        </p>
        {serverError ? (
          <p role="alert" className="text-destructive text-sm">
            {serverError}
          </p>
        ) : null}
        {requested ? (
          <p role="status" aria-live="polite" className="text-success text-sm">
            {t("email.pending")}
          </p>
        ) : null}
        <TextField
          control={form.control}
          name="newEmail"
          type="email"
          label={t("email.label")}
          autoComplete="email"
        />
        <SubmitButton pending={form.formState.isSubmitting}>{t("email.submit")}</SubmitButton>
      </form>
    </Form>
  )
}
