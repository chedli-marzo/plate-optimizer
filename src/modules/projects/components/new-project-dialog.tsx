"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"
import { projectValidators, type CreateProjectInput } from "@/modules/projects/validators"

/**
 * Create-project dialog (FT-020 · R5). Client RHF + the shared `create` validator; the
 * mutation runs through the `createProjectAction` passed as a prop (kept decoupled from the
 * app layer — the result type is declared locally). On success: close + navigate to the new
 * project — **no success toast** (it would be cut off by navigation; the R6 detail page owns
 * the created-feedback). Field errors come from the shared validator keys; an action error
 * is a toast. Reusable trigger label so the header and the empty-state CTA share the dialog.
 */
type CreateProjectResult =
  { readonly ok: true; readonly id: string } | { readonly ok: false; readonly error: string }

export function NewProjectDialog({
  action,
  triggerLabel,
}: {
  action: (input: CreateProjectInput) => Promise<CreateProjectResult>
  triggerLabel?: string
}) {
  const t = useTranslations("projects")
  const router = useRouter()
  const [open, setOpen] = useState(false)

  const form = useForm<CreateProjectInput>({
    resolver: zodResolver(projectValidators.create),
    defaultValues: { name: "" },
  })

  const onSubmit = async (values: CreateProjectInput) => {
    const result = await action(values)
    if (!result.ok) {
      toast.error(t(result.error))
      return
    }
    setOpen(false)
    form.reset()
    router.push(PROJECT_ROUTES.detail(result.id))
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">{triggerLabel ?? t("list.new.trigger")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("list.new.title")}</DialogTitle>
          <DialogDescription>{t("list.new.description")}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <FormField
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <FormItem>
                  <FormLabel>{t("list.new.nameLabel")}</FormLabel>
                  <FormControl>
                    <Input autoFocus {...field} />
                  </FormControl>
                  <FormMessage>
                    {fieldState.error ? t(fieldState.error.message ?? "errors.generic") : ""}
                  </FormMessage>
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {t("list.new.submit")}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
