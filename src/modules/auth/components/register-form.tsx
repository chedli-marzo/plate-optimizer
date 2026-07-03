"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { MailCheck } from "lucide-react"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Form } from "@/components/ui/form"
import { signUp } from "@/lib/auth-client"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { mapAuthError } from "@/modules/auth/map-auth-error"
import { authValidators, type RegisterInput } from "@/modules/auth/validators"

import { AuthFormFooter } from "./auth-form-footer"
import { PasswordField } from "./password-field"
import { SubmitButton } from "./submit-button"
import { TextField } from "./text-field"

export function RegisterForm() {
  const t = useTranslations("auth")
  const [serverError, setServerError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const form = useForm<RegisterInput>({
    resolver: zodResolver(authValidators.register),
    defaultValues: { name: "", email: "", password: "" },
  })

  const onSubmit = async (values: RegisterInput) => {
    setServerError(null)
    try {
      const { error } = await signUp.email({
        name: values.name,
        email: values.email,
        password: values.password,
      })
      if (error) {
        setServerError(t(mapAuthError(error)))
        return
      }
      setSubmitted(true)
    } catch {
      toast.error(t("errors.generic"))
    }
  }

  if (submitted) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 text-center">
        <MailCheck className="text-primary size-8" aria-hidden />
        <p className="font-medium">{t("verifyNotice.title")}</p>
        <p className="text-muted-foreground text-sm">{t("verifyNotice.description")}</p>
      </div>
    )
  }

  return (
    <>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError ? (
            <p role="alert" className="text-destructive text-sm">
              {serverError}
            </p>
          ) : null}
          <TextField
            control={form.control}
            name="name"
            label={t("fields.name")}
            autoComplete="name"
          />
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
            autoComplete="new-password"
          />
          <SubmitButton pending={form.formState.isSubmitting}>{t("register.submit")}</SubmitButton>
        </form>
      </Form>
      <AuthFormFooter
        prompt={t("register.haveAccount")}
        linkLabel={t("register.signIn")}
        href={AUTH_ROUTES.login}
      />
    </>
  )
}
