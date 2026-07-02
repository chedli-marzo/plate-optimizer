/**
 * Canonical auth route paths (FT-010). One place to change a route; referenced across the
 * auth feature instead of hardcoded strings, so pages/links/guards stay consistent as the
 * app grows (FT-020+). Client- and server-safe (plain constants).
 */
export const AUTH_ROUTES = {
  login: "/login",
  register: "/register",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  home: "/",
} as const
