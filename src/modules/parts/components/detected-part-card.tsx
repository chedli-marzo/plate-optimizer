import { useTranslations } from "next-intl"

import { Card, CardContent, CardFooter } from "@/components/ui/card"

import type { DetectedPartView } from "../repositories/detected-part.repository"
import { ConfirmPartDialog, type ConfirmAction } from "./confirm-part-dialog"
import { DetectedEntityBadge } from "./detected-entity-badge"
import { PartPreview } from "./part-preview"

/**
 * One detected part (FT-040 · R6 · §4) — an **isomorphic** card: the SVG `PartPreview`, a source-entity
 * `DetectedEntityBadge`, the bounding-box dimensions (`w × h mm`), and the client `ConfirmPartDialog`.
 * Only the dialog is interactive; the card itself renders on the server. The `action` is threaded
 * through as a prop (never imported).
 */
const round = (n: number): number => Math.round(n * 10) / 10

export function DetectedPartCard({
  part,
  projectId,
  action,
}: {
  part: DetectedPartView
  projectId: string
  action: ConfirmAction
}) {
  const t = useTranslations("parts")
  const w = round(part.boundingBox.maxX - part.boundingBox.minX)
  const h = round(part.boundingBox.maxY - part.boundingBox.minY)
  const dimensions = t("detected.dimensions", { w, h })

  return (
    <Card className="gap-3">
      <CardContent className="space-y-3">
        <div className="flex aspect-square items-center justify-center rounded-md border bg-muted/30 p-2">
          <PartPreview
            polygon={part.polygon}
            boundingBox={part.boundingBox}
            label={dimensions}
            className="size-full"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <DetectedEntityBadge kind={part.sourceEntityType} />
          <span className="text-sm text-muted-foreground tabular-nums">{dimensions}</span>
        </div>
      </CardContent>
      <CardFooter className="justify-end">
        <ConfirmPartDialog projectId={projectId} detectedPartId={part.id} action={action} />
      </CardFooter>
    </Card>
  )
}
