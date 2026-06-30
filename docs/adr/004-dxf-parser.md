# ADR-004: DXF parsing library for part detection

- **Status:** Accepted
- **Date:** 2026-06-29
- **Deciders:** Engineering

## Context

The MVP's core input is **DXF** files (PRD §7 File Upload). The Upload/Parts
modules must parse DXF geometry, detect **closed outlines**, and convert them
into the internal `Part` polygon contract (architecture §13):

```typescript
Part { id, polygon, quantity, material, thickness, rotationAllowed }
```

The nesting engine only understands this internal model — the parser is an
adapter that maps DXF entities (LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE, SPLINE)
into closed polygons. DWG/STEP/PDF are explicitly out of scope for the MVP
(PRD §5). Parsing must run server-side, validate untrusted input, and never trust
the file (CLAUDE.md file upload rules).

## Decision

Use the **`dxf-parser`** library (parse DXF text into an entity AST) and build a
thin `ParseDXFService` (architecture §9) that:

1. Parses entities into geometry.
2. Stitches connected segments and tessellates arcs/splines into polylines.
3. Detects **closed loops** and emits internal `Part` polygons.

The third-party library is confined to the parser adapter; downstream modules
depend only on the internal `Part` model, never on DXF types.

## Options Considered

### Option A — `dxf-parser` + custom geometry layer (chosen)

- Pros: Focused, well-used parser producing a clean entity AST; we own the
  closed-loop detection and tessellation (the actual product value); zero coupling
  of DXF types into the domain.
- Cons: We must implement segment stitching, arc/spline tessellation, and
  loop-closing ourselves.

### Option B — `dxf` (combined parser + SVG writer)

- Pros: Parsing plus rendering helpers in one package.
- Cons: Bundles rendering concerns we don't need server-side; less control over
  the geometry → polygon mapping.

### Option C — Write a bespoke DXF parser

- Pros: Full control; no dependency.
- Cons: DXF is a large, quirky format; high effort and bug risk for little MVP
  gain — reinventing a solved problem.

## Consequences

- The parser is an **adapter** behind the internal `Part` contract. Future
  parsers (PDF, SVG, STEP, DWG, AI extraction — PRD §10, architecture §12) plug in
  by producing the same `Part` model with **no downstream changes**.
- Security: validate MIME type, extension, and size before parsing; sanitize
  filenames; reject malformed DXF early with typed errors (architecture §15–16).
- Geometry correctness (closing tolerance, arc/spline tessellation resolution) is
  our responsibility and must be unit-tested (architecture §20).
- We accept maintaining the geometry layer; the parser dependency stays isolated
  and swappable.

## References

- `docs/PRD.md` §5 Non-Goals, §7 Part Detection, §10 Roadmap
- `docs/architecture.md` §12–13, §21
</content>
