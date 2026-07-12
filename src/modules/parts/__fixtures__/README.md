# FT-040 DXF fixtures

Canonical end-to-end DXF samples for the parse → detect → review pipeline (R2 `DxfParser`, R3
`detectParts`, R4 `ParseService`, R6 review UI). Two files cover the two **successful** parse outcomes
— the third branch (parse failure) is exercised by malformed-byte fixtures inline in the adapter tests.

| File                | Entities                                                     | Outcome                                                                      | Branch it locks                                                                                                                                        |
| ------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sample-parts.dxf`  | 1 closed `LWPOLYLINE` (100×50) + 1 `CIRCLE` (r20) + 1 `LINE` | `PARSED`, **2** detected parts, **1** `UNSUPPORTED_ENTITY` warning           | happy path — all three per-entity results (detected polygon, detected circle, ignored-with-warning) in one file                                        |
| `north-arrow-2.dxf` | ~33 `SPLINE` (real AutoCAD AC1015 export)                    | `PARSED`, **0** detected parts, **33** `UNSUPPORTED_ENTITY(SPLINE)` warnings | success-with-zero-parts — input entirely outside the supported set (`LWPOLYLINE`/`POLYLINE`/`CIRCLE`); proves **"no parts detected" ≠ "parse failed"** |

`north-arrow-2.dxf` is the canonical **negative** fixture: it validates the parser/detector when the
drawing has no supported geometry. SPLINE/ARC/ELLIPSE tessellation is deliberately **out of the MVP
scope** (a substantial parser feature — tolerance, adaptive subdivision, closedness, determinism — not
an incremental add); see `04-dxf-parsing.md` § Detection scope.
