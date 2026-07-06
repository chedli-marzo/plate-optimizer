"use client"

import { useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { useTranslations } from "next-intl"
import type { Control, FieldPath, FieldValues } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"

/**
 * Password field with a show/hide toggle (FT-010 · R5), wired to React Hook Form.
 *
 * The toggle sits outside `FormControl` — `FormControl` (Radix `Slot`) forwards `id` /
 * `aria-*` to its single child, so the input must be that child for the aria wiring to
 * land on the input, not a wrapper.
 */
export function PasswordField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  autoComplete,
}: {
  control: Control<TFieldValues>
  name: FieldPath<TFieldValues>
  label: string
  autoComplete: "current-password" | "new-password"
}) {
  const t = useTranslations("auth")
  const [visible, setVisible] = useState(false)

  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <div className="relative">
            <FormControl>
              <Input
                type={visible ? "text" : "password"}
                autoComplete={autoComplete}
                className="pr-9"
                {...field}
              />
            </FormControl>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute top-1/2 right-1 -translate-y-1/2"
              onClick={() => setVisible((v) => !v)}
              aria-label={t(visible ? "actions.hidePassword" : "actions.showPassword")}
            >
              {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </Button>
          </div>
          <FormMessage>
            {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
          </FormMessage>
        </FormItem>
      )}
    />
  )
}
