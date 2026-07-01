# Design System (UI Foundation)

# Automated Sheet Nesting SaaS

**Status:** MVP
**Last Updated:** 2026-06-30

> The mini design system — the reference for **all** UI in this project. Read it
> before initializing shadcn/ui (FT-000 · R4.5) and before building any component.
> It exists so humans and AI assistants produce consistent spacing, color,
> typography, and interaction patterns. Values map directly to shadcn/Tailwind
> tokens; **components consume tokens, never hardcoded values.**

**In one sentence:** a modern, engineering-focused B2B SaaS with a dark-first,
information-dense interface — prioritizing clarity, speed, accessibility, and
consistency over visual ornamentation, using semantic tokens, reusable components,
and desktop-optimized layouts while staying fully responsive and WCAG AA.

---

## 1. Design Principles

- **Functional over decorative** — emphasize data and actions, not visual flair:
  clean layouts, minimal gradients, few animations, strong hierarchy, whitespace
  around key actions. (Reference feel: GitHub, Linear, Vercel, Figma, Fusion 360.)
- **Dark-first** — both themes first-class; dark is the default. Engineers work long
  sessions beside dark CAD tools (VS Code, AutoCAD, SolidWorks) (principles §4).
- **Dense, not cluttered** — prefer tables, side panels, toolbars, and property
  inspectors over large marketing-style cards.
- **Desktop-primary, fully responsive** — most use is desktop in offices/workshops
  (1440px+, dual monitors). Build mobile-first (methodology), optimize for desktop
  (target); tablets/phones supported, not the primary design target (principles §1).
- **Accessibility first** — WCAG AA minimum (principles §2).
- **Consistency over customization** — reuse shared components; don't reinvent.

---

## 2. Color System

Use **semantic roles**, never raw hex/named colors in components. These map to
shadcn CSS variables (defined in `globals.css`, light + dark):

| Role                    | Token                               | Use                                                          |
| ----------------------- | ----------------------------------- | ------------------------------------------------------------ |
| Background / Foreground | `background` / `foreground`         | page surface + text                                          |
| Card / Popover          | `card`, `popover` (+ `-foreground`) | raised surfaces                                              |
| Primary                 | `primary` (+ `-foreground`)         | main actions, focus emphasis                                 |
| Secondary               | `secondary`                         | secondary actions                                            |
| Muted                   | `muted` (+ `-foreground`)           | subtle backgrounds, hints                                    |
| Accent                  | `accent`                            | hover/active surface                                         |
| Destructive             | `destructive`                       | delete, irreversible actions                                 |
| Success                 | `success`                           | success states _(custom token — **added** R5)_               |
| Warning                 | `warning`                           | warnings, experimental flags _(custom token — **added** R5)_ |
| Border / Input / Ring   | `border`, `input`, `ring`           | dividers, fields, focus ring                                 |

- **Palette is mostly neutral.** `success`/`warning`/`destructive` map to green /
  amber / red. The shadcn `radix-nova` base is monochrome by default.
- **Primary accent: blue** (applied R5). `--primary` is a professional blue
  (`oklch(0.55 0.19 256)` light / `oklch(0.56 0.19 256)` dark) with white
  foreground; `--ring` matches for blue focus rings. Dark tuned to 0.56 so button
  text hits AA (4.55:1). Rest of the palette stays neutral.
- **Contrast (WCAG AA, audited R5):** all text ≥ 4.5:1, all UI/icons/borders ≥ 3:1,
  in both themes. `text-primary` on background is ~4.2:1 in dark — fine for accents/
  links/icons, not for long body text.
- **Avoid:** purple gradients, neon colors, heavy shadows.
- Always pair surface + `-foreground` for contrast; verify AA in **both** themes.

---

## 3. Typography

**Two fonts only** (both via `next/font`):

- **Geist Sans (`font-sans`)** — ALL UI: navigation, buttons, forms, tables, dialogs,
  menus, and **headings**. No serif anywhere — a consistent sans UI reads modern and
  cohesive for this audience.
- **Geist Mono (`font-mono`)** — technical values where aligned digits aid scanning:
  dimensions (`1250 mm`), sheet sizes (`3000 × 1500`), coordinates, IDs, file names,
  and percentages in reports (`92.47%`). Pair with `tabular-nums`.

  ```text
  Sheet size     3000 × 1500 mm     ← label Geist, value Geist Mono
  Utilization    92.47%             ← label Geist, value Geist Mono
  ```

**Scale** (Tailwind):

| Level | Size (approx) | Class                 | Weight       |
| ----- | ------------- | --------------------- | ------------ |
| H1    | 32px          | `text-3xl`            | 600 Semibold |
| H2    | 24px          | `text-2xl`            | 600 Semibold |
| H3    | 20px          | `text-xl`             | 500 Medium   |
| Body  | 14–16px       | `text-sm`/`text-base` | 400 Regular  |
| Small | 12–13px       | `text-xs`/`text-sm`   | 400 Regular  |

- Use the scale only; no arbitrary `text-[…]`.
- The heading font is wired via `--font-sans` → Geist (`globals.css` `@theme`); do not
  introduce a serif/display face without an explicit branding decision.

---

## 4. Spacing Scale

Tailwind scale only (rem multiples of 4px). Allowed steps:

```
1  2  3  4  6  8  12  16   (= 4 8 12 16 24 32 48 64 px)
```

**Use the spacing scale only — no arbitrary values (`p-[13px]`).** Default gaps:
`gap-2` within a control group, `gap-4` between groups, `gap-6`/`gap-8` between
sections.

---

## 5. Border Radius

Driven by shadcn `--radius`:

| Token        | Use                        |
| ------------ | -------------------------- |
| `rounded-sm` | inputs, small chips        |
| `rounded-md` | buttons, fields (default)  |
| `rounded-lg` | cards, dialogs             |
| `rounded-xl` | large surfaces / marketing |

Don't mix random radii; pick from the scale.

---

## 6. Shadows / Elevation

| Elevation | Class           | Use                    |
| --------- | --------------- | ---------------------- |
| Flat      | none / `border` | inline content, tables |
| Low       | `shadow-sm`     | cards                  |
| Medium    | `shadow-md`     | dropdowns, popovers    |
| High      | `shadow-lg`     | dialogs/modals         |

Prefer borders over shadows for dense data UI; reserve shadow for true overlays.

---

## 7. Component Rules

- All buttons use the shadcn **Button**; never a custom `<button>` styled ad hoc.
- All inputs/forms use the shared field layout (React Hook Form + Zod).
- All dialogs/confirms go through the **global modal provider** (`useModal`), never
  a locally-mounted dialog.
- Tables follow one consistent structure (header, density, empty/loading states).
- Toasts via the global Sonner toaster only.
- **Never build a custom button/input/dialog if a shared component exists.**
- Components are presentational — no business logic (principles §10).

---

## 8. Icons

- **Library:** Lucide (`lucide-react`, ships with shadcn).
- **Size:** `16` (inline/text), `20` (buttons/nav). Avoid mixed sizes in one row.
- **Stroke:** default `2`.
- **Placement:** icon before label, `gap-2`; icon-only buttons need an
  `aria-label` (translation key).

---

## 9. Responsive Breakpoints

Tailwind defaults; **mobile-first** (base = mobile, prefix up):

| Prefix | Min width | Intent                            |
| ------ | --------- | --------------------------------- |
| (base) | 0         | mobile                            |
| `sm`   | 640       | large phone                       |
| `md`   | 768       | tablet                            |
| `lg`   | 1024      | desktop (primary for dense views) |
| `xl`   | 1280      | wide desktop                      |
| `2xl`  | 1536      | extra-wide                        |

Dense views (parts table, nesting canvas) are optimized at `lg`+ but must remain
usable (scroll/stack) from base. No horizontal page scroll at any width.

---

## 10. Motion

- Subtle and consistent: **150–200ms**, ease-out; transitions on color/opacity/
  transform only.
- Use shadcn/Radix built-in animations; avoid bespoke keyframes.
- **Respect `prefers-reduced-motion`** — disable non-essential animation.

---

## 11. Layout & Density

The app uses a workspace shell, not a marketing layout:

```text
────────────────────────────────────
 Top navigation
────────────────────────────────────
 Sidebar │ Toolbar
         │ Content (tables / canvas)
         │ Inspector (optional, contextual)
```

- Familiar pattern (GitHub / Linear / Figma / CAD apps).
- **Tables over cards** for collections. Prefer:

  ```text
  Projects
  ───────────────────────────────
  Name        Updated     Status
  Project A   Today       Ready
  Project B   Yesterday   Draft
  ```

  over oversized cards.

- Use side panels / inspectors / collapsible sections for detail, not modal-heavy
  flows.

---

## 12. Patterns

- **Tables are central** (projects, parts, sheets, reports, billing) — invest in one
  robust, consistent table component early; every table has header / sort / density /
  empty / loading states.
- **Forms are plain** — top-aligned label + field, no floating labels or decoration:

  ```text
  Sheet width
  [____]      Material  [ Steel ▾ ]
  ```

- **Charts are simple & labeled** (utilization, waste %, cost breakdown) — clarity
  over flashy visualization.
- **Numbers** use `font-mono` + `tabular-nums` so measurements align for comparison.
- **Toasts are subtle, not loud.** Neutral background by default (`--popover`);
  success/error/warning use a **faint tinted background** (`--toast-*-bg`) with a
  **colored border + icon** (status token) and **neutral, high-contrast text** — never
  full-saturated backgrounds or white-on-color. (Colored text on the faint tint is too
  low-contrast for small text, so status color rides the icon/border.)

---

## 13. Inspiration

Draw from: **GitHub** (familiar patterns), **Linear** (spacing/typography/
interactions), **Vercel** (minimal/professional), **Figma** (panels/workspace),
**Autodesk Fusion** (engineering density), **VS Code** (dark theme consistency).

---

## Related

- `docs/principles.md` — mobile-first / a11y / i18n / dark-mode-first
- `docs/features/00-fondation/R5-app-shell-providers.md` — wires shadcn + theme
- `docs/architecture.md` §Styling
</content>
