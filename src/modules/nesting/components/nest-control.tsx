"use client"

import { useState, useTransition } from "react"
import { Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Nest trigger control (FT-060 · R5). Client island over the injected `action` (a Server Action) so
 * `modules/nesting` never imports the app layer / `@/server/di` (ADR-012) — the page passes the real
 * `runNestingAction`. `useTransition` drives the run-pending state; a `!ok` result renders its `nesting`
 * i18n key inline. After every attempt it calls `router.refresh()` so the summary reflects the newest
 * committed job — including a freshly-persisted `FAILED` job on `PART_TOO_LARGE` (the action only
 * revalidates on success, so this covers the error-with-persisted-job case without coupling the action
 * to the error semantics).
 *
 * The action-result type is **owned here** (the `NestingParametersForm` precedent): the real
 * `runNestingAction` (which also returns `job`/`sheets`) conforms to this leaner shape structurally.
 */
/** A translated-error descriptor: an i18n `key` under `nesting`, plus optional ICU `params`. */
export interface NestRunError {
  readonly key: string
  readonly params?: Record<string, string | number>
}

export type NestRunResult =
  { readonly ok: true } | { readonly ok: false; readonly error: NestRunError }

/** The packing mode the user runs with (FT-170) — FAST bbox or ACCURATE true-shape. */
type NestMode = "FAST" | "ACCURATE"

export function NestControl({
  projectId,
  action,
  disabled,
  accurateEnabled = true,
}: {
  projectId: string
  action: (input: { projectId: string; mode: NestMode }) => Promise<NestRunResult>
  disabled: boolean
  /** FT-170 — ACCURATE is a Pro entitlement; when false the mode is shown locked (server also enforces). */
  accurateEnabled?: boolean
}) {
  const t = useTranslations("nesting")
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<NestMode>("FAST")

  // When the project isn't nesting-ready, show a muted hint instead of a (dead) button.
  if (disabled) {
    return <p className="text-sm text-muted-foreground">{t("run.disabledHint")}</p>
  }

  const onClick = () => {
    setError(null)
    startTransition(async () => {
      const result = await action({ projectId, mode })
      if (!result.ok) setError(t(result.error.key, result.error.params))
      // Refresh regardless of outcome so the summary shows the newest job (incl. a persisted FAILED one).
      router.refresh()
    })
  }

  const modes: readonly NestMode[] = ["FAST", "ACCURATE"]
  return (
    <div className="flex flex-col gap-3">
      <div
        role="radiogroup"
        aria-label={t("run.mode.label")}
        className="inline-flex w-fit rounded-md border border-border p-0.5"
      >
        {modes.map((m) => {
          const locked = m === "ACCURATE" && !accurateEnabled
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              disabled={isPending || locked}
              title={locked ? t("run.mode.proHint") : undefined}
              onClick={() => setMode(m)}
              className={cn(
                "flex items-center gap-1.5 rounded px-3 py-1 text-sm font-medium transition-colors",
                mode === m
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
                locked && "cursor-not-allowed opacity-60 hover:text-muted-foreground",
              )}
            >
              {t(m === "FAST" ? "run.mode.fast" : "run.mode.accurate")}
              {locked ? (
                <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                  {t("run.mode.proBadge")}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(mode === "FAST" ? "run.mode.fastHint" : "run.mode.accurateHint")}
      </p>
      <div>
        <Button type="button" onClick={onClick} disabled={isPending} aria-busy={isPending}>
          {isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {isPending ? t("run.running") : t("run.button")}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
