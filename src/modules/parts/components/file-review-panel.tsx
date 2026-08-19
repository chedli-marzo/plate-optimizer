"use client"

import { type ReactNode, useState, useTransition } from "react"
import { Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import type { FileStatus } from "@/server/db"

import type { ParseWarning } from "../domain/parsed-drawing"
import { parseErrorPresentation, type ParseErrorToken } from "../parse-error-presentation"
import { warningPresentation } from "../warning-presentation"

/**
 * The per-file review panel (FT-040 · R6 · §Deliberate) — the one genuinely-interactive island. It
 * owns the **Parse / Re-parse** trigger + the **transient** warnings (from the parse response only,
 * never persisted); the server-rendered `DetectedPartsGrid` is slotted as `{children}` so the SVG/data
 * stays on the server. The `action` is a prop (type declared locally); the status badge is passed in
 * as `statusBadge` so `modules/parts` never imports `modules/uploads` (the service's boundary rule).
 *
 * In-flight: only the **button** is disabled + relabelled `Parsing…` (the warnings list stays
 * dismissible, the grid stays readable) — while `useTransition` is pending **and** while a cold load
 * catches `status === "PARSING"`. A FAILED file shows its `parseErrorPresentation` message (an unknown/
 * null token falls back to `errors.generic`, never the raw token). Two translators: namespaced `t`
 * ("parts") for chrome, root `tRoot` for the absolute keys the presentation maps hold.
 */
export type ParseResult =
  | { readonly ok: true; readonly detected: readonly unknown[]; readonly warnings: ParseWarning[] }
  | { readonly ok: false; readonly error: string }

export type ParseAction = (input: { projectId: string; fileId: string }) => Promise<ParseResult>

const isParseErrorToken = (token: string): token is ParseErrorToken =>
  token in parseErrorPresentation

export function FileReviewPanel({
  projectId,
  fileId,
  fileName,
  status,
  parseError,
  statusBadge,
  action,
  children,
}: {
  projectId: string
  fileId: string
  fileName: string
  status: FileStatus
  parseError: string | null
  statusBadge: ReactNode
  action: ParseAction
  children?: ReactNode
}) {
  const t = useTranslations("parts")
  const tRoot = useTranslations()
  const [warnings, setWarnings] = useState<ParseWarning[]>([])
  const [pending, startTransition] = useTransition()

  const isParsing = pending || status === "PARSING"
  const label = status === "UPLOADED" ? t("parse.parse") : t("parse.reparse")

  const failedMessage =
    status === "FAILED"
      ? parseError && isParseErrorToken(parseError)
        ? tRoot(parseErrorPresentation[parseError].key)
        : t("errors.generic")
      : null

  const onParse = () => {
    startTransition(async () => {
      const result = await action({ projectId, fileId })
      if (!result.ok) {
        toast.error(t(result.error))
        return
      }
      setWarnings(result.warnings)
      toast.success(
        t("parse.summary", { parts: result.detected.length, warnings: result.warnings.length }),
      )
    })
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-medium break-all">{fileName}</span>
          {statusBadge}
        </div>
        <Button size="sm" onClick={onParse} disabled={isParsing} aria-busy={isParsing}>
          {isParsing ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {isParsing ? t("parse.parsing") : label}
        </Button>
      </div>

      {failedMessage ? (
        <p role="alert" className="text-sm text-destructive">
          {failedMessage}
        </p>
      ) : null}

      {warnings.length > 0 ? (
        <div role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{t("warning.title")}</p>
            <Button variant="ghost" size="sm" onClick={() => setWarnings([])}>
              {t("warning.dismiss")}
            </Button>
          </div>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {warnings.map((w, i) => (
              <li key={`${w.code}-${w.handle ?? i}`}>
                {tRoot(warningPresentation[w.code].key)}
                {w.entityType || w.handle ? (
                  <span className="text-muted-foreground/80">
                    {" — "}
                    {t("warning.detail", {
                      entityType: w.entityType ?? "",
                      handle: w.handle ?? "",
                    })}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {children}
    </div>
  )
}
