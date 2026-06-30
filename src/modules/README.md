# Modules

Business domains as self-contained vertical slices. Each module owns its full stack
and exposes a public surface (services/types); other modules never reach into a
module's internals (e.g. its repositories).

See `docs/architecture-design.md` §1 and `docs/principles.md` §7.

## Per-module shape

```text
modules/<domain>/
├── api/            # controllers: request → service → response (+ Server Actions)
├── services/       # business logic; returns typed Result<T, DomainError>
├── repositories/   # the only place Prisma is accessed
├── validators/     # Zod schemas for every external input
├── types/          # module-owned types
├── components/      # UI (Server Components by default)
├── hooks/          # client hooks
└── utils/          # module-local helpers (optional)
```

Planned domains (per `docs/features/main.md`): `auth`, `users`, `projects`,
`uploads`, `parts`, `nesting`, `reports`, `billing`, `settings`.

## Rules

- Business logic lives in `services`, never in `api/` or `components/`.
- Database access lives in `repositories`; no Prisma import elsewhere.
- API routes / Server Actions stay thin: authenticate → authorize → validate →
  call service → map result.
- Reusable, business-logic-free code belongs in `src/shared`, not here.
</content>
