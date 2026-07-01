# FT-000 · R5 — App Shell & Providers

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R5
**Depends on:** R1 (scaffold), R2 (tooling), R4.5 ([design system](../../design-system.md))
**Goal:** the root layout wires every global provider so later features inherit
theming, i18n, data-fetching, toasts, and modals for free — built dark-first,
mobile-first, i18n-first, accessible (principles §1–4).

> **Branch:** `chore/ft-000-r5-shell` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> **Progress (2026-07-01) — R5 COMPLETE:**
>
> - [x] Commit 1 — shadcn/ui init + tokens + **blue primary**
> - [x] Commit 2 — next-themes dark-first + ThemeToggle
> - [x] Commit 3 — next-intl en/fr (cookie-based) + LocaleSwitcher (Server Action)
> - [x] Commit 4 — TanStack Query provider (client-safe `isDevelopment` for Devtools)
> - [x] Commit 5 — global Sonner Toaster (subtle semantic colors) + modal provider (`useModal`)
> - [x] Commit 6 — composed root layout (metadata, body classes, full provider stack)
> - [x] Bonus — local-only `/dev` component gallery (`src/app/dev/`)
> - [x] Fixes — Geist font var bug (was serif), cursor-pointer on interactive elements (Tailwind v4)
>
> Provider stack: `NextIntlClientProvider → ThemeProvider → QueryProvider → ModalProvider → {children}` + `<Toaster/>`.
> All verified via `pnpm typecheck && pnpm lint && pnpm format:check && pnpm build`.

---

## Design

- **Provider stack** lives in `src/app/layout.tsx` (Server Component) wrapping a
  small set of Client provider components from `src/shared/components/providers/`.
- **Provider nesting** is not architecturally significant, but Theme and Intl
  providers must wrap any UI providers that depend on theme or locale (e.g. Toaster
  and ModalProvider).
- **shadcn/ui** supplies accessible Radix-based primitives + design tokens (CSS
  variables) — the basis for dark mode (principles §4) and a11y (principles §2).
  Components live at **`src/shared/components/ui`** (enforced via `components.json`
  aliases — one location, no per-author drift).
- **Theme:** `next-themes`, `class` strategy on `<html>`, no flash
  (`suppressHydrationWarning`). `defaultTheme="dark"` with `enableSystem={true}` —
  on first visit dark is used unless a system or saved preference overrides it.
- **i18n:** `next-intl`, locales `en` + `fr`. **MVP uses cookie-based locale (no
  URL `[locale]` segment)** to avoid restructuring `app/` now. `<html lang>` reflects
  the active locale. No hardcoded strings.
- **Data fetching:** TanStack Query with **MVP defaults** (`staleTime`, retry) —
  expected to evolve as mutations and background refetching arrive. Devtools dev-only.
- **Toasts:** Sonner, one global `<Toaster />`.
- **Global modal/dialog:** a context-based imperative host so features open
  dialogs/confirms without each wiring their own. API is implementation-agnostic
  (`showDialog(...)` / `showConfirm(...)`), backed by shadcn `Dialog`/`AlertDialog`.
- **Component model:** pages and layouts remain Server Components by default; only
  provider wrappers and interactive UI are Client Components.

> **Decision — i18n routing:** cookie-based locale for the MVP (simpler, no `app/`
> restructure). **Tradeoff:** localized URLs are not separately indexed by search
> engines until URL-based routing is introduced — relevant since SEO is a product
> goal. Revisit `[locale]` URL routing when SEO/shareable localized URLs matter. RTL
> (Arabic) is roadmap; use logical CSS properties now (principles §3).

---

## Commit 1 — Initialize shadcn/ui

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Init shadcn (writes `components.json`, token CSS vars, `cn` util):
   ```bash
   pnpm dlx shadcn@latest init
   ```
   Choose base color / style per [`docs/design-system.md`](../../design-system.md)
   §2 (neutral base, CSS variables). **Set the `components.json` aliases so UI
   components resolve to `@/shared/components/ui`** (one enforced location). Confirm
   dark-mode tokens are present in `globals.css`, and **add the custom `success` /
   `warning` tokens** (both themes) called for in design-system §2.
2. Add the primitives R5 needs:
   ```bash
   pnpm dlx shadcn@latest add button dropdown-menu dialog alert-dialog sonner
   ```

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.
- Components land in `src/shared/components/ui`; `cn` helper exists.

**Commit**

```
feat: initialize shadcn/ui with design tokens
```

---

## Commit 2 — Theme provider (dark-first)

**Time:** one day · **Complexity:** 2/5

**Steps**

1. `pnpm add next-themes`.
2. `src/shared/components/providers/theme-provider.tsx` (Client) wrapping
   `next-themes` `ThemeProvider` with `attribute="class"`, `defaultTheme="dark"`,
   `enableSystem`.
3. In `app/layout.tsx`: add `suppressHydrationWarning` to `<html>`; wrap children in
   `ThemeProvider`.
4. `ThemeToggle` component (`shared/components/theme-toggle.tsx`) using a shadcn
   dropdown — light / dark / system; accessible labels (translation keys, R5 i18n).

**Verify**

- Toggling switches `<html class="dark">`/light and persists across reload.
- No theme flash on load; no hardcoded colors (tokens only).

**Commit**

```
feat: add dark-first theme provider and toggle
```

---

## Commit 3 — Internationalization (next-intl, en + fr)

**Time:** 2 days · **Complexity:** 4/5

**Steps**

1. `pnpm add next-intl`.
2. `messages/en.json` + `messages/fr.json` — start with `common.*` keys (app name,
   theme labels, generic actions).
3. next-intl request config (`src/i18n/request.ts`) resolving locale from a cookie
   (default `en`); `next.config.ts` plugin wiring.
4. Wrap the tree in `NextIntlClientProvider`; set `<html lang={locale}>`.
5. A `LocaleSwitcher` (Client) writing the locale cookie + refreshing.

**Verify**

- App renders `en` and `fr`; switching updates copy and `<html lang>`.
- No user-facing string is hardcoded in the shell (lint/PR rule, principles §3).

**Commit**

```
feat: add next-intl with en and fr locales
```

---

## Commit 4 — TanStack Query provider

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `pnpm add @tanstack/react-query` and `-D @tanstack/react-query-devtools`.
2. `src/shared/components/providers/query-provider.tsx` (Client): a `QueryClient`
   with defaults (`staleTime: 60s`, `retry: 1`), memoized in state; mount
   `<ReactQueryDevtools />` only when `env.NODE_ENV !== "production"`.
3. Add to the layout provider stack.

**Verify**

- `pnpm build` passes; Devtools appear in dev only.

**Commit**

```
feat: add TanStack Query provider
```

---

## Commit 5 — Toaster + Global modal provider

**Time:** one day · **Complexity:** 3/5

**Steps**

1. **Toaster:** mount Sonner `<Toaster />` (theme-aware) once in the layout.
2. **Modal host:** `src/shared/components/providers/modal-provider.tsx` (Client) — a
   context exposing an implementation-agnostic API `showDialog(...)` /
   `showConfirm(...)`, backed by shadcn `Dialog` / `AlertDialog`; renders a single
   host so features call the hook instead of mounting their own dialogs.
3. Expose `useModal()` hook (with `showDialog` / `showConfirm`) from `src/shared/hooks`.

**Verify**

- A **temporary dev route/component** (e.g. `app/_dev/page.tsx`) fires a toast and
  opens a confirm dialog; remove it once verified.
- Dialog is keyboard-navigable and focus-trapped (Radix); contrast OK both themes.

**Commit**

```
feat: add Sonner toaster and global modal provider
```

---

## Commit 6 — Compose the root layout

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `app/layout.tsx` (Server Component) composes the stack:
   ```text
   <html lang={locale} suppressHydrationWarning>
     <body>
       <NextIntlClientProvider>
         <ThemeProvider>
           <QueryProvider>
             <ModalProvider>
               {children}
               <Toaster />
             </ModalProvider>
           </QueryProvider>
         </ThemeProvider>
       </NextIntlClientProvider>
   ```
2. Configure **default** (non-localized) metadata (title/description). Localized
   metadata is deferred until URL-based i18n is adopted — App Router metadata is
   server-side and wiring it to translations adds complexity not worth it for the MVP.
3. Ensure the body uses semantic tokens and a full-height shell:
   `min-h-screen bg-background text-foreground`, mobile-first responsive.

**Verify**

- `pnpm dev` boots; theme + locale + toast + modal all work together.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

**Commit**

```
feat: compose global provider stack in root layout
```

---

## Definition of Done for R5

- [x] shadcn/ui initialized; tokens drive all colors (verified: no hardcoded hex in authored src).
- [x] Dark mode default; toggle works and persists; no flash. _(no-flash confirmed by config; eyeball at `/dev`.)_
- [x] `en` + `fr` render; locale switch works (Server Action); `<html lang>` correct; no hardcoded strings in the shell.
- [x] TanStack Query provider mounted; Devtools dev-only (`isDevelopment`).
- [x] Global Toaster and modal/confirm host available via `useModal()`.
- [x] Keyboard-navigable (Radix) ✅. **AA contrast audited & closed:** all text ≥4.5:1
      (buttons 4.55 dark / 4.74 light after tuning dark `--primary` to `oklch(0.56 …)`),
      all UI/icons/borders ≥3:1. Toast status color moved to icon+border (neutral text)
      to keep small text readable.
- [ ] **Responsive validation deferred** to the feature that introduces the dashboard
      shell (FT-020 or whichever builds the main app layout) — no nav/sidebar chrome
      exists at FT-000 to validate.
- [x] All providers live in `src/shared/components/providers`; `layout.tsx` is composition only.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

> **Next:** R6 — Platform routes & states.
> </content>
