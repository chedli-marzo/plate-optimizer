"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useForm, useWatch } from "react-hook-form"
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
import type { NestingParametersValues } from "@/modules/nesting"
import { nestingParametersSchema } from "@/modules/nesting/validators"
import type { NestingParametersFields } from "@/modules/nesting/validators"
import { cn } from "@/lib/utils"

/**
 * Sheet & cutting-constraints form (FT-050 · R4). Client island over the shared shadcn `Form`
 * primitives + the R2 `nestingParametersSchema` (same schema the service validates with). Server-fed
 * `defaultValues`; the mutation runs through the injected `action` (a Server Action) so this module
 * component never imports the app layer / `@/server/di` (ADR-012). One `useTranslations("nesting")` —
 * every key (validation / errors / labels) is `nesting`-relative.
 *
 * The action result type is **owned here** (the `UpdateNameForm` precedent): the real
 * `saveNestingParametersAction` conforms to it structurally at the page (composition root).
 */
export type NestingParametersActionResult =
  | { readonly ok: true; readonly parameters: NestingParametersValues }
  | { readonly ok: false; readonly error: string }

// The schema uses `z.coerce`, so the RHF value type (input) differs from the parsed output. `useForm`
// is typed `<input, context, output>`: fields hold raw input while values (`handleSubmit`) are coerced.
type FormInput = z.input<typeof nestingParametersSchema>
type NestingFormControl = Control<FormInput, unknown, NestingParametersFields>

// Native <select> styled to match the shared Input (dark-mode aware). One control → no abstraction.
const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30"

/**
 * `NestingParametersValues` → RHF form shape: the optional `material`/`pricePerSheet` are `null` in the
 * domain but a controlled input wants `""`. The R2 `emptyToNull` preprocess maps them back on submit.
 */
const toFormValues = (v: NestingParametersValues): FormInput => ({
  ...v,
  material: v.material ?? "",
  pricePerSheet: v.pricePerSheet ?? "",
  pricePerKg: v.pricePerKg ?? "",
})

/** Repeated numeric field (label + unit + coerced number input + translated message). */
function NumberField({
  control,
  name,
  unit,
  optional,
}: {
  control: NestingFormControl
  name: FieldPath<FormInput>
  unit?: string
  optional?: boolean
}) {
  const t = useTranslations("nesting")
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          <FormLabel>
            {t(`form.fields.${name}`)}
            {unit ? ` (${unit})` : ""}
            {optional ? (
              <span className="text-muted-foreground"> · {t("form.optional")}</span>
            ) : null}
          </FormLabel>
          <FormControl>
            <Input
              type="number"
              step="any"
              inputMode="decimal"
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

export function NestingParametersForm({
  projectId,
  defaultValues,
  action,
}: {
  projectId: string
  defaultValues: NestingParametersValues
  action: (
    input: { projectId: string } & NestingParametersFields,
  ) => Promise<NestingParametersActionResult>
}) {
  const t = useTranslations("nesting")
  const [serverError, setServerError] = useState<string | null>(null)
  const [savedOnce, setSavedOnce] = useState(false)

  const form = useForm<FormInput, unknown, NestingParametersFields>({
    resolver: zodResolver(nestingParametersSchema),
    defaultValues: toFormValues(defaultValues),
  })

  // Success is derived: shown after a save, hidden the moment the user edits again (no stale flag).
  const showSaved = savedOnce && !form.formState.isDirty

  // The cost basis drives which rate input is shown — only the active mode's rate is edited.
  const pricingMode = useWatch({ control: form.control, name: "pricingMode" })

  const onSubmit = async (values: NestingParametersFields) => {
    setServerError(null)
    setSavedOnce(false)
    const result = await action({ projectId, ...values })
    if (!result.ok) {
      setServerError(t(result.error))
      return
    }
    form.reset(toFormValues(result.parameters))
    setSavedOnce(true)
  }

  const mm = t("form.units.mm")

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6" noValidate>
        {serverError ? (
          <p role="alert" className="text-sm text-destructive">
            {serverError}
          </p>
        ) : null}
        {showSaved ? (
          <p role="status" aria-live="polite" className="text-sm text-success">
            {t("form.success")}
          </p>
        ) : null}

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
            {t("form.groups.sheet")}
          </legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField control={form.control} name="sheetWidth" unit={mm} />
            <NumberField control={form.control} name="sheetHeight" unit={mm} />
            <NumberField control={form.control} name="sheetThickness" unit={mm} />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
            {t("form.groups.material")}
          </legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              control={form.control}
              name="material"
              render={({ field, fieldState }) => (
                <FormItem>
                  <FormLabel>
                    {t("form.fields.material")}
                    <span className="text-muted-foreground"> · {t("form.optional")}</span>
                  </FormLabel>
                  <FormControl>
                    <Input type="text" {...field} value={(field.value ?? "") as string} />
                  </FormControl>
                  <FormMessage>
                    {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
                  </FormMessage>
                </FormItem>
              )}
            />
            <NumberField
              control={form.control}
              name="materialDensity"
              unit={t("form.units.kgm3")}
            />
            <FormField
              control={form.control}
              name="pricingMode"
              render={({ field, fieldState }) => (
                <FormItem>
                  <FormLabel>{t("form.fields.pricingMode")}</FormLabel>
                  <FormControl>
                    <select {...field} value={field.value as string} className={cn(SELECT_CLASS)}>
                      <option value="PER_SHEET">{t("form.pricing.perSheet")}</option>
                      <option value="PER_KG">{t("form.pricing.perKg")}</option>
                    </select>
                  </FormControl>
                  <FormMessage>
                    {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
                  </FormMessage>
                </FormItem>
              )}
            />
            {pricingMode === "PER_KG" ? (
              <NumberField control={form.control} name="pricePerKg" optional />
            ) : (
              <NumberField control={form.control} name="pricePerSheet" optional />
            )}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
            {t("form.groups.constraints")}
          </legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField control={form.control} name="kerf" unit={mm} />
            <NumberField control={form.control} name="minSpacing" unit={mm} />
            <NumberField control={form.control} name="edgeMargin" unit={mm} />
            <FormField
              control={form.control}
              name="rotationMode"
              render={({ field, fieldState }) => (
                <FormItem>
                  <FormLabel>{t("form.fields.rotationMode")}</FormLabel>
                  <FormControl>
                    <select {...field} value={field.value as string} className={cn(SELECT_CLASS)}>
                      <option value="NONE">{t("form.rotation.none")}</option>
                      <option value="STEP_90">{t("form.rotation.step90")}</option>
                      <option value="FREE">{t("form.rotation.free")}</option>
                    </select>
                  </FormControl>
                  <FormMessage>
                    {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
                  </FormMessage>
                </FormItem>
              )}
            />
          </div>
        </fieldset>

        <div>
          <Button
            type="submit"
            disabled={form.formState.isSubmitting}
            aria-busy={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {t("form.save")}
          </Button>
        </div>
      </form>
    </Form>
  )
}
