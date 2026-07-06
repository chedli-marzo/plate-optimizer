"use client"

import { useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { projectValidators, type RenameProjectInput } from "@/modules/projects/validators"

/**
 * Inline project rename (FT-020 · R6). **GitHub-style**, not always-editable: a view mode
 * (name + Edit) toggles to an RHF input (shared `rename` validator) + Save/Cancel — avoids
 * accidental tab-into-editing. The mutation runs through the `action` prop (kept decoupled
 * from the app layer; result type declared locally). On success the field leaves edit mode;
 * the R4 action revalidates this project's detail segment, so the Server Component re-renders
 * with the new name (no `router.refresh()` here). Field errors come from the shared validator
 * keys; an action error is a toast.
 */
type RenameResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export function RenameProjectField({
  id,
  name,
  action,
}: {
  id: string
  name: string
  action: (input: { id: string; name: string }) => Promise<RenameResult>
}) {
  const t = useTranslations("projects")
  const [editing, setEditing] = useState(false)

  const form = useForm<RenameProjectInput>({
    resolver: zodResolver(projectValidators.rename),
    defaultValues: { name },
  })

  const onSubmit = async (values: RenameProjectInput) => {
    const result = await action({ id, name: values.name })
    if (!result.ok) {
      toast.error(t(result.error))
      return
    }
    setEditing(false)
  }

  const startEditing = () => {
    form.reset({ name })
    setEditing(true)
  }

  const cancel = () => {
    form.reset({ name })
    setEditing(false)
  }

  if (!editing) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="truncate text-2xl font-semibold tracking-tight">{name}</h1>
        <Button type="button" variant="outline" size="sm" onClick={startEditing}>
          {t("overview.rename.edit")}
        </Button>
      </div>
    )
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="flex w-full max-w-md flex-wrap items-start gap-2"
        noValidate
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <FormItem className="flex-1">
              <FormControl>
                <Input autoFocus aria-label={t("overview.rename.label")} {...field} />
              </FormControl>
              <FormMessage>
                {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
              </FormMessage>
            </FormItem>
          )}
        />
        <Button type="submit" size="sm" disabled={form.formState.isSubmitting}>
          {t("overview.rename.save")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={cancel}>
          {t("overview.rename.cancel")}
        </Button>
      </form>
    </Form>
  )
}
