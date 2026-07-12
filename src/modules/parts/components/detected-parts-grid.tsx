import { useTranslations } from "next-intl"

import type { DetectedPartView } from "../repositories/detected-part.repository"
import { type ConfirmAction } from "./confirm-part-dialog"
import { DetectedPartCard } from "./detected-part-card"

/**
 * The per-file detected-parts grid (FT-040 · R6 · §4) — an **isomorphic** responsive grid of
 * {@link DetectedPartCard}s. An empty list on a PARSED file is a **success** state (a readable but
 * empty DXF), not an error: it renders `detected.empty`. The `action` is threaded to each card.
 */
export function DetectedPartsGrid({
  parts,
  projectId,
  action,
}: {
  parts: DetectedPartView[]
  projectId: string
  action: ConfirmAction
}) {
  const t = useTranslations("parts")

  if (parts.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("detected.empty")}</p>
  }

  return (
    <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
      {parts.map((part) => (
        <DetectedPartCard key={part.id} part={part} projectId={projectId} action={action} />
      ))}
    </div>
  )
}
