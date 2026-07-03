"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"

import { Form } from "@/components/ui/form"
import { authValidators, type ProfileNameInput } from "@/modules/auth/validators"

import { SubmitButton } from "./submit-button"
import { TextField } from "./text-field"

/**
 * Display-name update form (FT-010 · R9). Client-side RHF + the shared `profileName` validator;
 * the mutation runs through a **Server Action** passed in as `action` (so this module component
 * stays decoupled from the app layer). On success the field is rebased to the saved value —
 * optimistic, no full-route refresh (the action revalidates the dashboard server-side).
 */
export type UpdateNameActionResult =
  { readonly ok: true; readonly name: string } | { readonly ok: false; readonly error: string }

export function UpdateNameForm({
  currentName,
  action,
}: {
  currentName: string
  action: (input: ProfileNameInput) => Promise<UpdateNameActionResult>
}) {
  const t = useTranslations("settings")
  // Server-returned error keys are relative to the `auth` namespace (shared error map).
  const tAuth = useTranslations("auth")
  const [serverError, setServerError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const form = useForm<ProfileNameInput>({
    resolver: zodResolver(authValidators.profileName),
    defaultValues: { name: currentName },
  })

  const onSubmit = async (values: ProfileNameInput) => {
    setServerError(null)
    setSaved(false)
    const result = await action(values)
    if (!result.ok) {
      setServerError(tAuth(result.error))
      return
    }
    form.reset({ name: result.name })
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
            {t("name.success")}
          </p>
        ) : null}
        <TextField control={form.control} name="name" label={t("name.label")} autoComplete="name" />
        <SubmitButton pending={form.formState.isSubmitting}>{t("name.submit")}</SubmitButton>
      </form>
    </Form>
  )
}
