/**
 * `preferences` module barrel (FT-090) — the sanctioned surface for the transport layer (settings page
 * + Server Action) and the DI composition root. Mirrors the `nesting`/`reports` module barrels:
 * services + their value types, the field schema for form-level validation, and the error presentation.
 * Repositories/constants stay module-internal (imported only through the service).
 */
export {
  createPreferencesService,
  type PreferencesService,
  type PreferencesError,
  type PreferencesErrorCode,
  type UserPreferencesValues,
} from "./services/preferences.service"
export { DEFAULT_USER_PREFERENCES } from "./constants/default-preferences"
export {
  userPreferencesSchema,
  validateUserPreferences,
  type UserPreferencesFields,
} from "./validators/preferences-validators"
export { preferencesErrorPresentation } from "./map-preferences-error"
