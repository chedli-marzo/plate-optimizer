/**
 * The single, shared ordering for detected parts (FT-040 · R3) — reused by both the pure detector
 * (`detectParts`, R3) and the repository read (`listDetected`, R4), so the review grid never reshuffles
 * after persistence. See `04-dxf-parsing.md` R3 § Ordering.
 *
 * Comparison is by UTF-16 code unit (`<`/`>`) — locale-independent and environment-stable. NOT
 * `localeCompare`, whose result can drift with the Node/ICU version and locale (exactly the
 * nondeterminism this removes). DXF handles are hex strings (`"2A"`, `"1FF"`), so this is lexicographic,
 * not numeric-hex order — deterministic and reproducible, which is all the invariant requires.
 *
 * Ordering is enforced in application code (not via SQL `ORDER BY`), so it does not depend on the
 * database's collation: R4's `listDetected` fetches rows then sorts through this same comparator.
 */

/** Stable comparator: returns `0` for equal handles, so `Array.prototype.sort` preserves input order. */
export const bySourceEntityHandle = (
  a: { readonly sourceEntityHandle: string },
  b: { readonly sourceEntityHandle: string },
): number =>
  a.sourceEntityHandle < b.sourceEntityHandle
    ? -1
    : a.sourceEntityHandle > b.sourceEntityHandle
      ? 1
      : 0
