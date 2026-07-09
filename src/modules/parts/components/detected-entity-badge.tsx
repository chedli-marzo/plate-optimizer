import { useTranslations } from "next-intl"

import { Badge } from "@/components/ui/badge"

import { detectedEntityPresentation } from "../detected-entity-presentation"
import type { DetectedEntityKind } from "../domain/parsed-drawing"

/**
 * Renders a detected part's source-entity kind as a `Badge` (FT-040 · R6) — the `FileStatusBadge`
 * clone. A trivial lookup; all label/tone logic lives in {@link detectedEntityPresentation}.
 * Isomorphic (`useTranslations` works in Server + Client Components).
 *
 * The presentation map holds **fully-qualified** `parts.*` keys (branded `PartsKey`), so this uses a
 * **root** translator — unlike the namespaced `t` in components that render R5 action-result keys.
 */
export function DetectedEntityBadge({ kind }: { kind: DetectedEntityKind }) {
  const t = useTranslations()
  const { labelKey, variant } = detectedEntityPresentation[kind]
  return <Badge variant={variant}>{t(labelKey)}</Badge>
}
