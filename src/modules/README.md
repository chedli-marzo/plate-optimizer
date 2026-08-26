# Modules

Business domains as self-contained vertical slices. Each module owns its full stack
and exposes a public surface (services/types); other modules never reach into a
module's internals (e.g. its repositories).

See `docs/architecture.md` §4, `docs/principles.md` §7, and `docs/modules/`.

## Per-module shape

```text
modules/<domain>/
├── domain/         # pure rules + contracts — no I/O, no Prisma, no framework
├── repositories/   # the only place Prisma is accessed; curried on `Db`
├── services/       # business logic; returns typed Result<T, DomainError>; `server-only`
├── validators/     # Zod schemas for every external input; messages are i18n keys
├── components/     # UI (Server Components by default)
├── constants/      # module constants
├── map-<domain>-error.ts   # error code → { status, key }; `satisfies Record<Code, …>`
└── index.ts        # optional public barrel
```

Not every module has every folder — `reports` is stateless (no repositories), `auth`
owns no table (no service/repository), `nesting` adds `strategy/`, `metrics/` and
`benchmark/`. The per-module reference in `docs/modules/` describes what each one
actually contains.

**There is no `api/` folder.** Transports live in the app layer: route handlers under
`src/app/api/**` and Server Actions colocated with the page that uses them. There are
also no `hooks/`, `types/` or `utils/` folders today — module-owned types live in
`domain/` or beside the service that owns them.

Domains (8, all implemented): `auth`, `billing`, `nesting`, `parts`, `preferences`,
`projects`, `reports`, `uploads`.

## Rules

- Business logic lives in `services`, never in a route/action or a component.
- Database access lives in `repositories`; no Prisma import elsewhere (`@/server/db` is
  imported type-only outside them).
- Route handlers / Server Actions stay thin: authenticate → validate → call service →
  map result.
- **A module never imports another module.** Declare a local structural port
  (e.g. `ProjectAccessPort`) and let `src/server/di.ts` supply the real service.
- Never import `@/server/di` from inside a module; components receive Server Actions as
  props and declare the result type locally.
- Reusable, business-logic-free code belongs in `src/shared`, not here.

Per-module documentation: `docs/modules/<domain>.md`.
</content>
