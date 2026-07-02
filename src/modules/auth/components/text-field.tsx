"use client"

import { useTranslations } from "next-intl"
import type { Control, FieldPath, FieldValues } from "react-hook-form"

import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"

/**
 * Text form field wired to React Hook Form + the shared validators (FT-010 · R5).
 * Renders the label, input, and a translated validation message (the resolver stores
 * i18n keys under the `auth` namespace). Reused across the auth forms.
 */
export function TextField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  type = "text",
  autoComplete,
}: {
  control: Control<TFieldValues>
  name: FieldPath<TFieldValues>
  label: string
  type?: "text" | "email"
  autoComplete?: string
}) {
  const t = useTranslations("auth")

  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input type={type} autoComplete={autoComplete} {...field} />
          </FormControl>
          <FormMessage>
            {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
          </FormMessage>
        </FormItem>
      )}
    />
  )
}
