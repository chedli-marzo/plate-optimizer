// Test stub for the `server-only` package (FT-000 · R9).
//
// The real package throws when imported outside a React Server Component graph. In
// Vitest we alias `server-only` to this empty module (see `vitest.config.ts`) so
// `src/server/**` files import cleanly under test.
export {}
