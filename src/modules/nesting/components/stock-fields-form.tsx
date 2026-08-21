"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import type { Control, FieldPath } from "react-hook-form"
import type { z } from "zod"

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
// Value imports (schema) come from the leaf validators file, never the module barrel, which re-exports
// the `server-only` service and would poison this client bundle (the PreferencesForm precedent).
import {
  sheetStockSchema,
  type SheetStockFields,
} from "@/modules/nesting/validators/sheet-stock-validators"

/**
 * Shared add/edit form for a stock format (FT-160 · R2). Client island over the shadcn `Form` primitives
 * + the **same** `sheetStockSchema` the service validates with. `onSubmit` runs the injected Server Action
 * (via the dialog), so this module component never imports the app layer / `@/server/di` (ADR-012). One
 * `useTranslations("stock")`; every message is a `stock`-relative i18n key.
 */
type FormInput = z.input<typeof sheetStockSchema>
type StockFormControl = Control<FormInput, unknown, SheetStockFields>

/** A number/text field with a translated label (+ optional unit) and its coerced input. */
function TextField({
  control,
  name,
  type = "text",
  unit,
}: {
  control: StockFormControl
  name: FieldPath<FormInput>
  type?: "text" | "number"
  unit?: string
}) {
  const t = useTranslations("stock")
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          <FormLabel>
            {t(`form.fields.${name}`)}
            {unit ? ` (${unit})` : ""}
          </FormLabel>
          <FormControl>
            <Input
              type={type}
              step={type === "number" ? "any" : undefined}
              inputMode={type === "number" ? "decimal" : undefined}
              {...field}
              value={(field.value ?? "") as string | number}
            />
          </FormControl>
          <FormMessage>
            {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
          </FormMessage>
        </FormItem>
      )}
    />
  )
}

export function StockFieldsForm({
  defaultValues,
  onSubmit,
  submitLabel,
}: {
  defaultValues: FormInput
  onSubmit: (fields: SheetStockFields) => Promise<void>
  submitLabel: string
}) {
  const t = useTranslations("stock")
  const form = useForm<FormInput, unknown, SheetStockFields>({
    resolver: zodResolver(sheetStockSchema),
    defaultValues,
  })

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <TextField control={form.control} name="label" />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField control={form.control} name="width" type="number" unit="mm" />
          <TextField control={form.control} name="height" type="number" unit="mm" />
          <TextField control={form.control} name="thickness" type="number" unit="mm" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={form.control} name="material" />
          <TextField control={form.control} name="pricePerSheet" type="number" />
        </div>

        <FormField
          control={form.control}
          name="isActive"
          render={({ field }) => (
            <FormItem className="flex flex-row items-center gap-2">
              <FormControl>
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={Boolean(field.value)}
                  onChange={(e) => field.onChange(e.target.checked)}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  name={field.name}
                />
              </FormControl>
              <FormLabel className="!mt-0">{t("form.fields.isActive")}</FormLabel>
            </FormItem>
          )}
        />

        <div>
          <Button
            type="submit"
            disabled={form.formState.isSubmitting}
            aria-busy={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {submitLabel}
          </Button>
        </div>
      </form>
    </Form>
  )
}
