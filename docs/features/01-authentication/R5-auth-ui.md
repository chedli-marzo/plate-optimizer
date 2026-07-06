# FT-010 · R5 — Registration, Login & Logout UI

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R5
**Depends on:** R2 (auth API), R3 (`auth-client` + `getServerSession`), R4 (verification
email + `requireEmailVerification` on)
**Goal:** the first user-facing auth surface — `register`, `login`, and `logout` — built
on React Hook Form + the **shared Zod validators** that encode the password policy and
email normalization (Security Model), fully i18n'd with loading/error/blocked states.

> **Branch:** `feat/ft-010-r5-auth-ui` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Verify against current docs when implementing** — Better Auth client
> (`authClient.signUp.email` / `signIn.email` / `signOut`) result/error shape and the
> shadcn `form` API can change; confirm the installed versions.

---

## Design

### Validation rules are defined once, shared across all auth entry points (Security Model)

- One schema module — `src/modules/auth/validators/` — owns the rules; the **form**
  (client) and the **server** (Better Auth config + any Server Action) both consume it.
  Export a **single grouped `authValidators`** object (`.register` / `.login` / `.password`)
  plus inferred types, rather than loose individual schemas — it scales as change-password,
  forgot-password, profile, and email-change land.
- **Password policy:** **min 12, max 128 chars**, no forced composition, **never trimmed
  or normalized** (NIST 800-63B). Mirror server-side via Better Auth
  `emailAndPassword.minPasswordLength: 12` / `maxPasswordLength: 128` so client and server
  agree.
- **`name` policy (defined so it isn't left ambiguous):** **required**, **trimmed**,
  **1–100 chars** after trim, no other normalization. (Better Auth's `signUp.email`
  expects a `name`.)
- **Email normalization — one named helper `normalizeEmail(value)`** = `trim →
toLowerCase → normalize("NFKC")`. Both the Zod `transform` **and** the server reuse this
  exact function. **Client-side normalization is UX, not security** (a raw API call
  bypasses it), so **also normalize server-side**: a Better Auth
  `databaseHooks.user.create.before` (or a built-in normalize option if 1.6.23 exposes one
  — verify) calls `normalizeEmail` before storage + uniqueness.

### UI & flows

- **Route group `app/(auth)/`** with a shared `layout.tsx` that **redirects already
  authenticated users away** (via `getServerSession` → `redirect("/")` for now; the real
  dashboard target lands in R8/FT-020). Centered card layout, dark-mode + responsive.
- **Register** → `authClient.signUp.email({ email, password, name })`. On success, because
  `requireEmailVerification` is **on** (R4), show a **dedicated post-registration
  confirmation state** ("check your email to verify") rather than logging in — no dashboard
  access until verified (R7 adds resend).
- **Login** → `authClient.signIn.email({ email, password })`. On success redirect to `/`.
  An **unverified** account is blocked with a clear message (not a generic error). Links
  to register + forgot-password (R6).
- **Logout** → a client control calling `authClient.signOut()`. See Logout semantics.
- **States (every form):** disabled + spinner while submitting; **repeated submits ignored
  while pending** (guard on `isSubmitting`, so no accidental double registration); inline
  field errors from the resolver; a **non-field error region** (mapped from Better Auth via
  the shared mapper, **never** raw internal detail); Sonner toast on unexpected failure.
- **Refresh strategy (App Router):** on auth-state change, `router.refresh()` (re-fetch
  Server Components so the session-aware tree updates) **then** `router.replace(target)` —
  `replace`, not `push`, so auth pages don't linger in history.
- **i18n:** all copy via `next-intl` message keys (new `auth` namespace, en + fr). No
  hardcoded user-facing strings.

### Error mapping (centralized)

- A single **`mapAuthError(error) → messageKey`** (in `modules/auth`) converts a Better
  Auth error to a localized `auth.errors.*` key. Forms call it once for the non-field
  region — **no `switch(error.code)` scattered across components.** Unknown codes fall back
  to a generic key.
- **Login is deliberately non-enumerating:** **unknown email** and **wrong password**
  map to the **same** message (`auth.errors.invalidCredentials`). **Duplicate email** on
  register is consistent and doesn't confirm existence beyond what's unavoidable.

### Logout semantics

- **Await `signOut()` before navigating.** On success → `router.refresh()` then
  `router.replace("/login")`.
- **On failure (e.g. network):** the user is still logged in — **do not** navigate; show a
  Sonner error + let them retry. Never leave the UI claiming "logged out" while the session
  survives.
- Disabled + spinner while pending; repeated clicks ignored.

### Shared form components (avoid markup drift)

Register and login share structure, so extract into `src/modules/auth/components/`:

- `AuthCard` — the titled card shell used by both pages.
- `PasswordField` — labelled password input (show/hide toggle, aria wiring).
- `SubmitButton` — pending-aware submit (spinner + disabled).
- `AuthFormFooter` — the "already/need an account?" + secondary-link row.

Login/register forms compose these; no duplicated field/markup blocks.

### Accessibility

- Every field has an associated `<label>`; invalid fields set `aria-invalid` and link
  their message via `aria-describedby`.
- On failed submit, **focus moves to the first invalid field**; the non-field error region
  is announced (`role="alert"`).
- Full keyboard operability, including submit on Enter.

### Security / boundaries

- **No open redirect here.** R5 uses a **fixed** post-auth target (`/`). The validated
  `next` param is **R8's** job (parent Edge Cases) — R5 must not accept a client-supplied
  redirect.
- **Duplicate email** → Better Auth returns an "exists" error; surface a **consistent,
  non-enumerating** message (parent Edge Cases).
- Client components use **only** `@/lib/auth-client`; never import `@/server/*`.
- Forms are Client Components; the `(auth)` layout guard is a **Server Component**.

---

## Commit 1 — Form deps + shadcn primitives

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `pnpm add react-hook-form @hookform/resolvers`. Installed: `react-hook-form@7.80.0`,
   `@hookform/resolvers@5.4.0`.
2. `pnpm dlx shadcn@latest add form input label card` → adds `input`/`label`/`card` to
   `src/shared/components/ui`. **`form` is NOT in this project's `radix-nova` registry**
   (the CLI silently no-ops), so `form.tsx` was **hand-authored** — the canonical shadcn
   form component adapted to this repo's unified `radix-ui` package (`Slot.Root`, not
   `@radix-ui/react-slot`) + `cn`.
3. Sanity-check the generated files respect our conventions (no raw colors, dark-mode
   tokens, no ESLint violations).

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; new UI primitives import cleanly.

**Commit**

```
feat: add react-hook-form and shadcn form/input/label/card primitives
```

---

## Commit 2 — Auth validators + server-side policy/normalization

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `src/modules/auth/validators/` — a `normalizeEmail(value)` helper (trim → lowercase →
   NFKC), a password rule (12–128, **untrimmed**), a name rule (required, trimmed, 1–100),
   composed into a **grouped `authValidators`** object (`.register` / `.login` /
   `.password`) with inferred types exported.
2. `src/server/auth/auth.ts` — set `emailAndPassword.minPasswordLength: 12`,
   `maxPasswordLength: 128`; add server-side email normalization via
   `databaseHooks.user.create.before` calling the **same** `normalizeEmail` — **verify**
   whether 1.6.23 has a built-in normalize option and prefer it if so.
3. Unit tests (Vitest): valid register/login parse; invalid email rejected; password
   < 12 / > 128 rejected; password leading/trailing spaces **preserved**; `name` empty/>100
   rejected + trimmed; `normalizeEmail` collapses `" John@X.com "` and variants to
   `john@x.com`.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat: add shared auth validators and server password/email policy
```

---

## Commit 3 — `(auth)` layout + registration page

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `src/app/(auth)/layout.tsx` (**Server Component**) — `getServerSession()`; if
   authenticated `redirect("/")`. Centered, responsive, dark-mode card shell.
2. `src/modules/auth/components/` — the shared `AuthCard`, `PasswordField`,
   `SubmitButton`, `AuthFormFooter` + `mapAuthError(error)`.
3. `src/app/(auth)/register/page.tsx` + a `RegisterForm` Client Component — RHF +
   `zodResolver(authValidators.register)`, shadcn fields, `authClient.signUp.email`. On
   success → dedicated post-registration confirmation state. Loading, inline errors,
   non-field error region (via `mapAuthError`), focus-first-invalid, Sonner on unexpected
   failure. Link to login.
4. `auth` message keys (en + fr): labels, actions, `errors.*`, the confirmation notice.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- Manual: register renders in both themes + mobile; validation fires; a successful
  sign-up shows the verify-email state (a real submit writes to the live DB — your call).

**Commit**

```
feat: add auth route group layout and registration page
```

---

## Commit 4 — Login page

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/app/(auth)/login/page.tsx` + `LoginForm` — RHF + `zodResolver(authValidators.login)`,
   `authClient.signIn.email`, reusing the shared components + `mapAuthError`. On success →
   `router.refresh()` then `router.replace("/")`. **Unverified** → clear blocked message;
   **unknown email / wrong password** → the **same** `auth.errors.invalidCredentials`
   (non-enumerating). Links to register + forgot-password (R6 route may 404 until built).
2. `auth` message keys for login.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat: add login page
```

---

## Commit 5 — Logout control

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. A `LogoutButton` Client Component — **await** `authClient.signOut()`; on success
   `router.refresh()` then `router.replace("/login")`; **on failure stay put** (still
   logged in) + Sonner error + retry; disabled + spinner while pending; repeated clicks
   ignored (see Logout semantics).
2. Placed where a temporary authenticated affordance exists (e.g. the `/dev` gallery or a
   minimal header) until the real dashboard chrome lands in FT-020.
3. `auth` message key for the logout label + failure toast.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat: add logout control
```

---

## Test Requirements

Authored under R11 / the R9 harness (Vitest + Playwright). For R5:

### Unit

- **Validators** — `authValidators.register` / `.login` accept valid input; reject invalid
  email; password **< 12** and **> 128** rejected; password spaces **preserved**; `name`
  empty/`> 100` rejected and trimmed.
- **`normalizeEmail`** — `" John@X.com "`, `JOHN@x.com`, `john@x.com` → one canonical
  `john@x.com` (incl. an NFKC case).
- **`mapAuthError`** — known Better Auth codes → the expected `auth.errors.*` keys;
  unknown → the generic fallback; unknown-email and wrong-password → the **same** key.

### Component (Vitest + jsdom)

- `RegisterForm` / `LoginForm` — render fields + labels (i18n); show inline errors on
  invalid submit; **focus the first invalid field**; disable submit + **ignore repeated
  submits** while pending (mock `authClient`); render a Better Auth error in the non-field
  region (`role="alert"`, no raw internal detail); invalid fields set `aria-invalid`.

### E2E (later, R11)

- Full journey (register → verify → login → protected route → logout) is the R11
  Playwright spec; R5 provides the pages it drives.

---

## Definition of Done for R5

- [x] `react-hook-form@7.80.0` + `@hookform/resolvers@5.4.0` installed; shadcn
      `input`/`label`/`card` added + `form` hand-authored (not in the `radix-nova` registry).
- [x] `src/modules/auth/validators/` — grouped `authValidators` (register/login/password);
      password policy (12–128, untrimmed), `name` policy (required/trimmed/1–100), and a
      named `normalizeEmail` (trim/lowercase/NFKC); inferred types.
- [x] Server enforces the same: Better Auth `minPasswordLength`/`maxPasswordLength` +
      server-side email normalization reusing `normalizeEmail` (`user.create.before`).
- [x] Shared `modules/auth/components` (`AuthCard`/`TextField`/`PasswordField`/
      `SubmitButton`/`AuthFormFooter`) + centralized `mapAuthError`; no duplicated markup or
      scattered error switches.
- [x] `(auth)` layout redirects authenticated users away (server-side); centered,
      responsive, dark-mode.
- [x] `register` — signs up, shows the post-registration confirmation state; loading,
      inline + non-field errors, focus-first-invalid (RHF default); i18n.
- [x] `login` — signs in → refresh + replace `/`; unknown-email and wrong-password give
      the **same** non-enumerating error; i18n. (Unverified block relies on BA
      `EMAIL_NOT_VERIFIED` → `emailNotVerified`; exercised in R7.)
- [x] `logout` — awaits `signOut`, refresh + replace on success, stays put + retry on
      failure; pending state.
- [x] Accessibility — labels, `aria-invalid`/`aria-describedby` (shadcn `FormControl`),
      `role="alert"` non-field errors, focus management, keyboard submit.
- [x] No open redirect (fixed `/` target; `next` is R8). Client uses only `auth-client`.
- [x] i18n `auth` namespace complete in en + fr; no hardcoded strings.
- [x] Unit + component tests (validators; RegisterForm + LoginForm). LogoutButton has no
      standalone test (simple; covered manually + by the R11 e2e).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R5 COMPLETE (2026-07-02).** Pending user commits.
Verified: 60 tests green; `/register` + `/login` build. **Not manually exercised against a
live session** (a real sign-up writes to Neon + needs real Resend creds — deferred to your
smoke run, same as R4).

## Future methods (design accommodates, not built here)

Passkeys / WebAuthn, magic links, and OAuth (parent Future section) reuse this same
`(auth)` layout, shared components, and `authValidators`/`mapAuthError` structure — added
later as Better Auth plugins + extra entry points, without re-architecting R5.

> **Next:** R7 — email verification flow (blocked "verify your email" state + resend +
> callback), which pairs with the R5 registration entry point; then R6 (password reset).
