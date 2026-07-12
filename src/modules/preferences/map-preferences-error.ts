import type { PreferencesErrorCode } from "./services/preferences.service"

/**
 * Presentation for each {@link PreferencesErrorCode} (FT-090) — the single source the settings Server
 * Action reads: `.key` is an i18n key under the `settings` namespace. Mirrors
 * `nestingParamsErrorPresentation`. `satisfies Record<…>` makes a new code fail to compile until it has
 * a presentation. (`status` is carried for symmetry / a future API route, though FT-090 has no route.)
 */
export const preferencesErrorPresentation = {
  INVALID_FIELDS: { status: 400, key: "preferences.errors.invalidFields" },
  INTERNAL: { status: 500, key: "preferences.errors.generic" },
} satisfies Record<PreferencesErrorCode, { status: number; key: string }>
