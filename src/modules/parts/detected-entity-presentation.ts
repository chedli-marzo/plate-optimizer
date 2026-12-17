import type { VariantProps } from "class-variance-authority"

import type { badgeVariants } from "@/components/ui/badge"

import type { DetectedEntityKind } from "./domain/parsed-drawing"
import type { PartsKey } from "./parts-key"

/**
 * Presentation for a detected part's source-entity kind (FT-040 · R6) — the **single source** of the
 * `DetectedEntityBadge`'s label + tone. Mirrors `fileStatusPresentation` (uploads): `labelKey` +
 * `variant`, kept total over {@link DetectedEntityKind} by `satisfies Record<…>`.
 *
 * `labelKey` is a fully-qualified `parts.entity.*` key ({@link PartsKey}), resolved with a root
 * `useTranslations()`. All kinds share a neutral `secondary` tone — the badge is provenance, not a
 * status signal, so no kind is emphasized over another.
 */
type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>

export interface DetectedEntityPresentation {
  readonly labelKey: PartsKey
  readonly variant: BadgeVariant
}

export const detectedEntityPresentation = {
  LWPOLYLINE: { labelKey: "parts.entity.lwpolyline", variant: "secondary" },
  POLYLINE: { labelKey: "parts.entity.polyline", variant: "secondary" },
  CIRCLE: { labelKey: "parts.entity.circle", variant: "secondary" },
  ELLIPSE: { labelKey: "parts.entity.ellipse", variant: "secondary" },
  SPLINE: { labelKey: "parts.entity.spline", variant: "secondary" },
  STITCHED: { labelKey: "parts.entity.stitched", variant: "secondary" },
} satisfies Record<DetectedEntityKind, DetectedEntityPresentation>
