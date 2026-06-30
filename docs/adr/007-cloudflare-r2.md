# ADR-007: Cloudflare R2 for file storage

- **Status:** Accepted
- **Date:** 2026-06-30
- **Deciders:** Engineering

## Context

The app stores private DXF uploads and generated PDF reports (PRD §7; architecture
§Storage). The storage provider must be S3-compatible behind a `lib/storage.ts`
abstraction (architecture §10, risk R10) so it stays swappable. Tracked as decision
D3 in `DECISIONS-PENDING.md`.

## Decision

Use **Cloudflare R2** as the object storage provider. Files live in a private
bucket; PostgreSQL stores only metadata and object keys. Uploads and downloads use
application-authorized signed URLs.

## Options Considered

### Option A — Cloudflare R2 (chosen)

- Pros: S3-compatible API (portability, broad tooling); no egress fees → predictable
  cost; clean fit with signed upload/download URLs; independent of DB and auth
  providers.
- Cons: Separate vendor from the DB host; some S3 features lag AWS.

### Option B — AWS S3

- Pros: Reference S3 implementation; deepest ecosystem.
- Cons: Egress fees; cost less predictable for download-heavy report access.

### Option C — Supabase Storage

- Pros: Bundled if Supabase were chosen for DB/auth.
- Cons: Supabase was not chosen (ADR-005); would re-introduce platform coupling.

## Consequences

- Files are stored in a private R2 bucket; PostgreSQL stores only file metadata and
  object keys.
- All uploads and downloads are authorized by the application.
- Future AI services can access stored files without changing the storage
  architecture.
- The `lib/storage.ts` S3-compatible abstraction keeps R2 swappable.

## References

- `DECISIONS-PENDING.md` D3
- `docs/architecture.md` §10, `docs/architecture-design.md` risk R10
- `docs/features/main.md` FT-030
</content>
