/**
 * A fully-qualified i18n key into the `parts` namespace (FT-040 · R6). Used by the R6 presentation
 * maps (`parseErrorPresentation` / `warningPresentation` / `detectedEntityPresentation`) for their
 * `key`/`labelKey` fields.
 *
 * Branding the field type as `` `parts.${string}` `` — rather than a bare `string` — turns a stray
 * `uploads.*` (or any non-`parts`) key into a **compile error**, not a runtime dangling key that
 * silently renders the raw path. These maps therefore hold **absolute** keys (`parts.parseError.*`),
 * resolved with a root `useTranslations()` — distinct from the R4 `partErrorPresentation`, whose keys
 * are relative to the `parts` namespace.
 */
export type PartsKey = `parts.${string}`
