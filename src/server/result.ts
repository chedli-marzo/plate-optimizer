/**
 * Functional `Result` type — shared server-side error handling.
 *
 * Operations return `Result` instead of throwing, so failure is visible in the
 * signature and callers must handle it. Provider-agnostic: the data-access layer
 * (`src/server/db`) and the email layer both build on this. The error channel defaults
 * to `Error`; each layer narrows it to its own error type (`DbError`, `EmailError`, …).
 */
export type Result<T, E = Error> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E }

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value })

export const err = <E>(error: E): Result<never, E> => ({ ok: false, error })

export const isOk = <T, E>(
  result: Result<T, E>,
): result is { readonly ok: true; readonly value: T } => result.ok

/** Exhaustive pattern-match over a Result. */
export const match = <T, E, R>(
  result: Result<T, E>,
  handlers: { readonly ok: (value: T) => R; readonly err: (error: E) => R },
): R => (result.ok ? handlers.ok(result.value) : handlers.err(result.error))

/** Map the success value; pass failures through untouched. */
export const map = <T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> =>
  result.ok ? ok(fn(result.value)) : result
