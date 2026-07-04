/**
 * Canonical project route paths (FT-020). One place to change a route; referenced by the
 * Server Actions (`revalidatePath`) and the R5/R6 pages/links instead of hardcoded strings.
 * Client- and server-safe (plain constants + a pure path builder).
 */
export const PROJECT_ROUTES = {
  list: "/dashboard/projects",
  detail: (id: string): string => `/dashboard/projects/${id}`,
} as const
