/**
 * Shared project query contract (FT-020 · R3 · C1) — pure types, no I/O or framework.
 *
 * The single definition every layer points **down** to: the R3 validator parses external
 * input into `ListQuery`, the service consumes it, and the repository's `FindManyInput`
 * extends it. Living in the domain keeps the dependency arrows one-way
 * (`validator → domain ← service ← repository`) — nothing depends *up* on the service.
 */

/** List scope. All three exclude soft-deleted rows; this is a query scope, not auth. */
export type ProjectFilter = "active" | "archived" | "all"

/**
 * A validated list query. `cursor` is **opaque** — its keyset encoding is internal to the
 * repository; callers only pass back what a previous page returned. `limit` is bounded by
 * the R3 validator (`1..MAX_LIST_LIMIT`).
 */
export interface ListQuery {
  readonly filter: ProjectFilter
  readonly cursor?: string | null
  readonly limit: number
}
