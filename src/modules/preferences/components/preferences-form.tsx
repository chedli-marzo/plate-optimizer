"use client"

import { useState } from "react"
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
// Import the schema + types from their leaf files, NOT the module barrel: the barrel re-exports the
// `server-only` PreferencesService, which would poison this client bundle (the NestingParametersForm
// precedent — value imports come from `validators`, only types from the barrel).
import type { UserPreferencesValues } from "@/modules/preferences/constants/default-preferences"
import {
  userPreferencesSchema,
  type UserPreferencesFields,
} from "@/modules/preferences/validators/preferences-validators"
import { cn } from "@/lib/utils"

/**
 * User-preferences form (FT-090). Client island over the shared shadcn `Form` primitives + the shared
 * `userPreferencesSchema` (the same schema the service validates with). Server-fed `defaultValues`; the
 * mutation runs through the injected `action` (a Server Action) so this module component never imports
 * the app layer / `@/server/di` (ADR-012). One `useTranslations("settings")` — every key is
 * `settings`-relative (mirrors `NestingParametersForm`).
 *
 * Scope is deliberately the DB-backed defaults only: kerf/spacing/margin + preferred units. Theme +
 * language are surfaced by their existing switchers on the settings page, not by this form.
 */
export type PreferencesActionResult =
  | { readonly ok: true; readonly preferences: UserPreferencesValues }
  | { readonly ok: false; readonly error: string }

// The schema uses `z.coerce`, so the RHF input type differs from the parsed output.
type FormInput = z.input<typeof userPreferencesSchema>
type PreferencesFormControl = Control<FormInput, unknown, UserPreferencesFields>

// Native <select> styled to match the shared Input (dark-mode aware) — mirrors NestingParametersForm.
const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30"

/** Repeated numeric field (label + unit + coerced number input + translated message). */
function NumberField({
  control,
  name,
  unit,
}: {
  control: PreferencesFormControl
  name: FieldPath<FormInput>
  unit: string
}) {
  const t = useTranslations("settings")
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          <FormLabel>
            {t(`preferences.fields.${name}`)}
            {` (${unit})`}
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
            {fieldState.error ? t(fieldState.error.message ?? "preferences.errors.generic") : ""}
          </FormMessage>
        </FormItem>
      )}
    />
  )
}

export function PreferencesForm({
  defaultValues,
  action,
}: {
  defaultValues: UserPreferencesValues
  action: (input: UserPreferencesFields) => Promise<PreferencesActionResult>
}) {
  const t = useTranslations("settings")
  const [serverError, setServerError] = useState<string | null>(null)
  const [savedOnce, setSavedOnce] = useState(false)

  const form = useForm<FormInput, unknown, UserPreferencesFields>({
    resolver: zodResolver(userPreferencesSchema),
    defaultValues,
  })

  // Success is derived: shown after a save, hidden the moment the user edits again (no stale flag).
  const showSaved = savedOnce && !form.formState.isDirty

  const onSubmit = async (values: UserPreferencesFields) => {
    setServerError(null)
    setSavedOnce(false)
    const result = await action(values)
    if (!result.ok) {
      setServerError(t(result.error))
      return
    }
    form.reset(result.preferences)
    setSavedOnce(true)
  }

  const mm = t("preferences.units.mm")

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
            {t("preferences.success")}
          </p>
        ) : null}

        <fieldset className="flex flex-col gap-4">
          <legend className="text-sm font-medium">{t("preferences.groups.defaults")}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField control={form.control} name="defaultKerf" unit={mm} />
            <NumberField control={form.control} name="defaultMinSpacing" unit={mm} />
            <NumberField control={form.control} name="defaultEdgeMargin" unit={mm} />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-4">
          <legend className="text-sm font-medium">{t("preferences.groups.display")}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField
              control={form.control}
              name="units"
              render={({ field, fieldState }) => (
                <FormItem>
                  <FormLabel>{t("preferences.fields.units")}</FormLabel>
                  <FormControl>
                    <select {...field} value={field.value as string} className={cn(SELECT_CLASS)}>
                      <option value="MM">{t("preferences.units.mmOption")}</option>
                      <option value="IN">{t("preferences.units.inOption")}</option>
                    </select>
                  </FormControl>
                  <FormMessage>
                    {fieldState.error
                      ? t(fieldState.error.message ?? "preferences.errors.generic")
                      : ""}
                  </FormMessage>
                </FormItem>
              )}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("preferences.unitsHint")}</p>
        </fieldset>

        <div>
          <Button
            type="submit"
            disabled={form.formState.isSubmitting}
            aria-busy={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {t("preferences.save")}
          </Button>
        </div>
      </form>
    </Form>
  )
}
