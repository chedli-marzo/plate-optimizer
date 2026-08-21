import "server-only"

import { z } from "zod"

/**
 * Server-side environment variables.
 *
 * Validated once, at module load. A missing/invalid var throws here so the app
 * refuses to boot rather than failing deep inside a request. This module is the
 * ONLY place `process.env` is read on the server (enforced by ESLint — see R3).
 *
 * Guarded by `server-only`: importing it from a Client Component is a build error,
 * so secrets can never be bundled to the browser.
 *
 * Later features extend this schema with the vars they own (Stripe, Resend, R2, …).
 */
// FT-030 · R2 — object-storage config. The `STORAGE_*` vars are provider-neutral: the same set
// drives Cloudflare R2 and AWS S3 (both S3-compatible, one `@aws-sdk/client-s3` driver). They are
// optional at the schema level and required by the `superRefine` below only for a cloud driver, so
// dev/test/CI boot on the `fs` driver with no cloud credentials. Per-driver requirements:
//   r2 → STORAGE_ENDPOINT + STORAGE_BUCKET + static credentials (region defaults to "auto").
//   s3 → STORAGE_REGION + STORAGE_BUCKET; endpoint derived from region; credentials optional
//        (omit to use the AWS default provider chain — IAM roles on ECS/Lambda/EC2).

const serverSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    // Required — Neon pooled connection string, runtime (ADR-005). Migrations use
    // DIRECT_URL (unpooled), which is a Prisma-CLI-only var — see prisma.config.ts.
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    // Better Auth (FT-010) — required from FT-010 onward.
    BETTER_AUTH_SECRET: z.string().min(1, "BETTER_AUTH_SECRET is required"),
    BETTER_AUTH_URL: z.url(),
    // Vercel-injected deployment URLs (System Environment Variables — present only on Vercel, hence
    // optional; hostnames with no scheme). Used to add the deployment's OWN Vercel-issued origins to
    // Better Auth `trustedOrigins`, so auth works on every preview build without hardcoding the random
    // per-deploy hash — real Vercel origins only, never a wildcard.
    VERCEL_URL: z.string().optional(), // per-deploy: plate-optimizer-<hash>-…vercel.app
    VERCEL_BRANCH_URL: z.string().optional(), // stable per-branch: plate-optimizer-git-<branch>-…vercel.app
    VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(), // prod alias: plate-optimizer.vercel.app
    // Brevo transactional email (replaces Resend). `BREVO_API_KEY` authenticates the transactional
    // send API; `EMAIL_FROM`/`EMAIL_FROM_NAME` are the verified sender identity.
    BREVO_API_KEY: z.string().min(1, "BREVO_API_KEY is required"),
    EMAIL_FROM: z.email(),
    EMAIL_FROM_NAME: z.string().min(1).default("Plate Optimizer"),
    // Object storage (FT-030 · R2). Default `fs` so local dev/test needs no bucket.
    STORAGE_DRIVER: z.enum(["r2", "s3", "fs"]).default("fs"),
    LOCAL_STORAGE_DIR: z.string().default(".storage/objects"),
    STORAGE_ENDPOINT: z.url().optional(), // required for r2; omit for s3 (derived from region)
    STORAGE_REGION: z.string().optional(), // required for s3; defaults to "auto" for r2
    STORAGE_ACCESS_KEY_ID: z.string().optional(),
    STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
    STORAGE_BUCKET: z.string().optional(),
    // Upload limits (FT-030 · R3) — configurable per deploy, not magic values. Coerced from
    // the string env; defaults 25 MB / 20 files. Wired into the upload validators at the call
    // site (R4), never read inside the pure validator module.
    MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(26_214_400),
    MAX_UPLOAD_FILES: z.coerce.number().int().positive().default(20),
    // DXF parse caps (FT-040 · R2) — bound *structural* complexity within the upload byte cap, so a
    // pathological-but-small DXF can't DoS the synchronous parse. Injected at the DI call site
    // (R4/R3) into the pure parser/detector; never read inside those modules. MAX_DXF_ENTITIES and
    // MAX_ENTITY_VERTICES → TOO_COMPLEX; DXF_CIRCLE_SEGMENTS is the circle→polygon count (used R3).
    MAX_DXF_ENTITIES: z.coerce.number().int().positive().default(20_000),
    MAX_ENTITY_VERTICES: z.coerce.number().int().positive().default(10_000),
    DXF_CIRCLE_SEGMENTS: z.coerce.number().int().positive().default(64),
    // Loop-assembly stitch tolerance (FT-120 · R2) — the max endpoint distance (mm) at which two loose
    // segments are joined into one ring. 0.01 mm sits above float/rounding noise yet below any real
    // manufacturing gap; raise it for exports with sloppier endpoint coincidence. Injected at DI.
    LOOP_TOLERANCE: z.coerce.number().positive().default(0.01),
    // Tessellation output ceilings (FT-120 · R4) — bound the polygon vertices detection RETURNS, so a
    // pathological curve/bulge/stitched loop cannot balloon persistence + the SVG/PDF downstream. A
    // part over the per-entity cap, or a drawing over the per-drawing total, is reported as a
    // TOO_COMPLEX warning (never a giant polygon). Injected into `detectParts`; never read in-module.
    MAX_TESSELLATED_VERTICES_PER_ENTITY: z.coerce.number().int().positive().default(10_000),
    MAX_TESSELLATED_VERTICES_PER_DRAWING: z.coerce.number().int().positive().default(200_000),
    // Nesting work cap (FT-060 · R3) — bounds the expanded placement count (Σ part quantities) so a
    // synchronous FAST run stays inside the serverless timeout (risk R2). A run over the cap fails fast
    // with TOO_COMPLEX before packing. Injected into `NestingService` at the DI call site; never read
    // inside the module.
    MAX_NESTING_PARTS: z.coerce.number().int().positive().default(5_000),
    // ACCURATE-mode work cap (FT-170) — true-shape raster packing is heavier than FAST bbox packing, so a
    // synchronous ACCURATE run gets a LOWER placement cap to stay inside the timeout. Over the cap ⇒
    // TOO_COMPLEX before packing. Injected per-mode into `NestingService` at the DI call site.
    MAX_ACCURATE_PARTS: z.coerce.number().int().positive().default(500),
    // Stripe billing (FT-100 · ADR-003). Secret, server-side only. Stripe-hosted Checkout means NO
    // publishable key is needed on the client (we redirect to a server-created Checkout URL). Placeholder
    // defaults let dev/test/CI + a local production build boot with no real keys (the `STORAGE_*` /
    // Brevo convention: safe defaults, never a NODE_ENV-gated hard-fail that would break CI). A real
    // deployment MUST set these to real values (documented in `.env.example`); with placeholders the
    // billing endpoints simply reject every request (signature verify + API auth fail) rather than
    // charging anyone. `STRIPE_PRICE_PRO` is the Stripe Price id for the Pro subscription.
    STRIPE_SECRET_KEY: z.string().min(1).default("sk_test_placeholder"),
    STRIPE_WEBHOOK_SECRET: z.string().min(1).default("whsec_placeholder"),
    STRIPE_PRICE_PRO: z.string().min(1).default("price_placeholder"),
    // Public site origin (FT-110) — absolute base for canonical URLs, OpenGraph/Twitter image URLs, the
    // sitemap, and JSON-LD `url`s on the static marketing pages. Safe localhost default (the STORAGE/Brevo
    // convention — no NODE_ENV hard-fail); production sets the real origin. `getSiteUrl()`
    // (src/app/(marketing)/_config/site.ts) prefers this, then falls back to the Vercel-injected origins.
    SITE_URL: z.url().default("http://localhost:3000"),
  })
  .superRefine((val, ctx) => {
    const driver = val.STORAGE_DRIVER
    if (driver === "fs") return

    const missing = (key: string) =>
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `${key} is required when STORAGE_DRIVER=${driver}`,
      })

    // Both cloud drivers need a bucket.
    if (!val.STORAGE_BUCKET) missing("STORAGE_BUCKET")

    if (driver === "r2") {
      // R2 is account-endpoint addressed and uses static keys (no instance-role auth).
      if (!val.STORAGE_ENDPOINT) missing("STORAGE_ENDPOINT")
      if (!val.STORAGE_ACCESS_KEY_ID) missing("STORAGE_ACCESS_KEY_ID")
      if (!val.STORAGE_SECRET_ACCESS_KEY) missing("STORAGE_SECRET_ACCESS_KEY")
    }

    if (driver === "s3") {
      // S3 signs with a real region; the endpoint is derived from it. Credentials are optional
      // (the default provider chain covers IAM roles) but must be all-or-nothing if given.
      if (!val.STORAGE_REGION) missing("STORAGE_REGION")
      if (!!val.STORAGE_ACCESS_KEY_ID !== !!val.STORAGE_SECRET_ACCESS_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["STORAGE_SECRET_ACCESS_KEY"],
          message:
            "STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY must be set together (or both omitted to use the default credential chain)",
        })
      }
    }
  })

const parsed = serverSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n")
  throw new Error(`Invalid server environment variables:\n${details}`)
}

export const env = Object.freeze(parsed.data)

export type Env = typeof env
