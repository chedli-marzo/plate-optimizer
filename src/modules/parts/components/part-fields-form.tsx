"use client"

import type { ReactNode } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"

import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { confirmPartFieldsSchema, type ConfirmPartFields } from "@/modules/parts/validators"

/**
 * The shared manufacturing-fields form (FT-040 · R6 · §6) — one RHF form, two dialogs (confirm + edit).
 * Single validation source (`confirmPartFieldsSchema`, the R4 schema), single field layout, two call
 * sites: each dialog supplies its own `defaultValues` + `onSubmit` + `submitLabel` and wraps this in a
 * `Dialog`. Geometry is **never** a field here — it's copied server-side (the parent invariant).
 *
 * Field messages are `validation.*` keys under the `parts` namespace, resolved by the form. RHF's
 * `shouldFocusError` (default on) focuses the first invalid field on a blocked submit. The numeric
 * inputs hold strings the schema coerces on submit; `handleSubmit` hands `onSubmit` the coerced
 * {@link ConfirmPartFields}.
 */
export interface PartFieldDefaults {
  readonly quantity: number
  readonly thickness: number | ""
  readonly material: string
  readonly rotation: number
}

export function PartFieldsForm({
  defaultValues,
  onSubmit,
  submitLabel,
  footerSlot,
}: {
  defaultValues: PartFieldDefaults
  onSubmit: (fields: ConfirmPartFields) => Promise<void>
  submitLabel: string
  footerSlot?: ReactNode
}) {
  const t = useTranslations("parts")
  const form = useForm({
    resolver: zodResolver(confirmPartFieldsSchema),
    defaultValues,
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          control={form.control}
          name="quantity"
          render={({ field, fieldState }) => (
            <FormItem>
              <FormLabel>{t("confirm.fields.quantity")}</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  {...field}
                  value={field.value as string | number}
                />
              </FormControl>
              <FormMessage>
                {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
              </FormMessage>
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="thickness"
          render={({ field, fieldState }) => (
            <FormItem>
              <FormLabel>{t("confirm.fields.thickness")}</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  {...field}
                  value={field.value as string | number}
                />
              </FormControl>
              <FormMessage>
                {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
              </FormMessage>
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="material"
          render={({ field, fieldState }) => (
            <FormItem>
              <FormLabel>{t("confirm.fields.material")}</FormLabel>
              <FormControl>
                <Input autoComplete="off" {...field} />
              </FormControl>
              <FormMessage>
                {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
              </FormMessage>
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="rotation"
          render={({ field, fieldState }) => (
            <FormItem>
              <FormLabel>{t("confirm.fields.rotation")}</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={360}
                  step="any"
                  {...field}
                  value={field.value as string | number}
                />
              </FormControl>
              <FormMessage>
                {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
              </FormMessage>
            </FormItem>
          )}
        />
        <div className="flex justify-end gap-2">
          {footerSlot}
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Form>
  )
}
