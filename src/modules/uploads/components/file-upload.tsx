"use client"

import { useRef, useState, useTransition } from "react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { hasDxfExtension } from "@/modules/uploads/validators"

import { uploadReasonKey } from "../map-upload-reason"
import type { RejectedItem, UploadBatchResult } from "../services/upload.service"

/**
 * Dropzone upload (FT-030 · R6 · C2) — a drag-and-drop / click `.dxf` picker that submits through
 * the `uploadFilesAction` passed as a **prop** (the component stays app-decoupled; the result type
 * is declared locally). Client pre-checks (extension / size / count) are **UX only** — the server
 * re-validates and is the source of truth (it also runs the content sniff the client can't). A file
 * failing a pre-check is shown rejected **without** being sent; everything else is submitted and any
 * server rejection is merged into the same inline list.
 *
 * **Feedback is indeterminate, not a percentage** — Server Actions expose no upload progress, so a
 * per-file bar would be fabricated. While the action runs, the submitted names show with an
 * "uploading" note inside a `useTransition` pending state; on completion the uploaded files appear
 * in the RSC list (refreshed via the action's `revalidatePath`) and rejections render below.
 */
type UploadResult =
  | { readonly ok: true; readonly result: UploadBatchResult }
  | { readonly ok: false; readonly error: string }
type UploadAction = (projectId: string, formData: FormData) => Promise<UploadResult>

interface UploadLimits {
  readonly maxBytes: number
  readonly maxFiles: number
}

export function FileUpload({
  projectId,
  action,
  limits,
}: {
  projectId: string
  action: UploadAction
  limits: UploadLimits
}) {
  const t = useTranslations("uploads")
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [pendingNames, setPendingNames] = useState<string[]>([])
  const [rejected, setRejected] = useState<RejectedItem[]>([])
  const [pending, startTransition] = useTransition()

  const submit = (fileList: FileList | null) => {
    const files = fileList ? Array.from(fileList) : []
    if (files.length === 0) return

    // Batch-count pre-check mirrors the server's whole-request `TOO_MANY_FILES`.
    if (files.length > limits.maxFiles) {
      toast.error(t("errors.tooManyFiles"))
      return
    }

    // Per-file pre-checks — the cheap, honest subset (no content sniff; that's server-only).
    const clientRejected: RejectedItem[] = []
    const toSend: File[] = []
    for (const file of files) {
      if (!hasDxfExtension(file.name)) clientRejected.push({ name: file.name, reason: "EXTENSION" })
      else if (file.size === 0) clientRejected.push({ name: file.name, reason: "EMPTY" })
      else if (file.size > limits.maxBytes)
        clientRejected.push({ name: file.name, reason: "TOO_LARGE" })
      else toSend.push(file)
    }
    setRejected(clientRejected)

    if (toSend.length === 0) return

    const formData = new FormData()
    for (const file of toSend) formData.append("files", file)
    setPendingNames(toSend.map((file) => file.name))

    startTransition(async () => {
      const result = await action(projectId, formData)
      setPendingNames([])
      if (!result.ok) {
        toast.error(t(result.error))
        return
      }
      // Merge server-side rejections with the client pre-check rejections already shown.
      setRejected((prev) => [...prev, ...result.result.rejected])
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="button"
        tabIndex={0}
        aria-disabled={pending}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            inputRef.current?.click()
          }
        }}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          submit(event.dataTransfer.files)
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center transition-colors",
          dragging ? "border-primary bg-muted/50" : "border-border hover:bg-muted/30",
          pending && "pointer-events-none opacity-60",
        )}
      >
        <p className="text-sm font-medium">{t("dropzone.label")}</p>
        <Button type="button" variant="outline" size="sm" disabled={pending} tabIndex={-1}>
          {t("dropzone.browse")}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".dxf"
          multiple
          className="sr-only"
          onChange={(event) => {
            submit(event.target.files)
            event.target.value = "" // allow re-selecting the same file
          }}
        />
      </div>

      {pending && pendingNames.length > 0 && (
        <ul aria-live="polite" className="flex flex-col gap-1">
          {pendingNames.map((name) => (
            <li key={name} className="text-sm text-muted-foreground">
              {t("dropzone.uploading", { name })}
            </li>
          ))}
        </ul>
      )}

      {rejected.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-destructive">{t("dropzone.rejectedTitle")}</p>
          <ul className="flex flex-col gap-1">
            {rejected.map((item, index) => (
              <li key={`${item.name}-${index}`} className="text-sm text-muted-foreground">
                <span className="font-medium break-all">{item.name}</span> —{" "}
                {t(uploadReasonKey(item.reason))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
