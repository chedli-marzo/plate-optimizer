import { describe, expect, it } from "vitest"

import enMessages from "../../../messages/en.json"
import frMessages from "../../../messages/fr.json"

import { detectedEntityPresentation } from "./detected-entity-presentation"
import { partErrorPresentation } from "./map-part-error"
import { parseErrorPresentation } from "./parse-error-presentation"
import { warningPresentation } from "./warning-presentation"

/**
 * The dangling-key guard (FT-040 · R6 · C1): every i18n key R4/R5/R6 references through a presentation
 * map or the field validators must have a backing entry in **both** `en` and `fr`. A missing entry
 * would render the raw key at runtime — this fails the build instead.
 *
 * Keys come from the single sources, not a hand-copied list: `partErrorPresentation` (relative
 * `errors.*`, resolved under the `parts` namespace) and the three R6 maps (absolute `parts.*`). The
 * `validation.*` set mirrors `confirmPartFieldsSchema` / the request validators (`part-validators.ts`).
 */
const VALIDATION_KEYS = [
  "idInvalid",
  "listScope",
  "quantityInvalid",
  "quantityMin",
  "thicknessPositive",
  "materialRequired",
  "materialMax",
  "rotationRange",
] as const

const REFERENCED_KEYS: string[] = [
  // R4 PartError → i18n (relative keys under the `parts` namespace).
  ...Object.values(partErrorPresentation).map((p) => `parts.${p.key}`),
  // R6 presentation maps (already fully-qualified `parts.*`).
  ...Object.values(parseErrorPresentation).map((p) => p.key),
  ...Object.values(warningPresentation).map((p) => p.key),
  ...Object.values(detectedEntityPresentation).map((p) => p.labelKey),
  // R4/R5 field + request validation messages.
  ...VALIDATION_KEYS.map((k) => `parts.validation.${k}`),
  // Warnings-list chrome the UI renders alongside the per-code label.
  "parts.warning.title",
  "parts.warning.detail",
]

const resolve = (messages: Record<string, unknown>, dottedKey: string): unknown =>
  dottedKey.split(".").reduce<unknown>((node, segment) => {
    if (node && typeof node === "object" && segment in node) {
      return (node as Record<string, unknown>)[segment]
    }
    return undefined
  }, messages)

const LOCALES = [
  ["en", enMessages],
  ["fr", frMessages],
] as const

describe("parts i18n keys resolve", () => {
  for (const [locale, messages] of LOCALES) {
    it(`resolves every referenced key in ${locale} to a non-empty string`, () => {
      for (const key of REFERENCED_KEYS) {
        const value = resolve(messages as Record<string, unknown>, key)
        expect(value, `${locale}: missing "${key}"`).toBeTypeOf("string")
        expect((value as string).length, `${locale}: empty "${key}"`).toBeGreaterThan(0)
      }
    })
  }
})
