# AI Context — for AI coding agents

Read this before making any change. It compresses everything needed to continue development without prior chat context.

## Project purpose

Ryzion is a multi-tenant SaaS OS for the **event industry** (weddings included, but never wedding-only). 21 modules under `/app/*` share one organization/role model, a Supabase Postgres backend with RLS, and a Lovable-AI-Gateway-backed copilot.

## Architecture (must-know)

- **Framework**: TanStack Start v1 on Cloudflare Workers (`nodejs_compat`). React 19. Vite 7.
- **Router**: file-based in `src/routes/`. Dots become slashes (`app.crm.tsx` → `/app/crm`). Never create `src/pages/`.
- **Server logic**: `createServerFn` in `src/lib/*.functions.ts`. Public HTTP endpoints in `src/routes/api/public/*`.
- **DB**: Supabase Postgres. 33 public tables. RLS on every business table.
- **Auth**: Supabase Auth (email/password). Bearer attached by `attachSupabaseAuth` client middleware in `src/start.ts`.
- **Styling**: Tailwind v4 with tokens in `src/styles.css`. Never hardcode colors.

## Folder responsibilities

See `PROJECT_ARCHITECTURE.md`. Short version:
- `src/routes/` — pages + api routes.
- `src/components/ryzion-app/<module>.tsx` — module UI.
- `src/lib/<module>.functions.ts` — server RPC.
- `src/lib/*.server.ts` — server-only helpers, filename-based bundler protection.
- `src/integrations/supabase/*` — **auto-generated, do NOT edit**.
- `supabase/migrations/*.sql` — schema history.

## Coding conventions

- File names: kebab-case or dot-nested for routes.
- Server fns: camelCase verbs. Always Zod-validated. Always `.middleware([requireSupabaseAuth])` except public reads.
- SQL: snake_case. Plural table names.
- Design tokens: `--op-bg`, `--op-panel`, `--op-fg`, `--op-line`, `--op-brand`. Everything else derived.

## Business rules

1. **Every user belongs to at least one organization.** Signup → onboarding wizard → default org created.
2. **`profiles.current_organization_id` is the active tenant.** If NULL, RLS denies everything by design.
3. **Superadmin is platform-level**, org-role is per-tenant. They compose.
4. **Wedding is one event type of 25.** Never write copy that implies wedding-only.
5. **Storage assets belong to an org.** Object keys will be prefixed `org/{org_id}/`.
6. **Razorpay live keys** work only when `VITE_APP_ENV=production` (guarded by `assertPaymentEnv()`).

## Database rules

- New table → `organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE`.
- Every table → RLS enabled + `GRANT SELECT, INSERT, UPDATE, DELETE ON public.<t> TO authenticated;` + `GRANT ALL … TO service_role;` in the **same migration**.
- Every table → `set_org` + `touch` triggers.
- SECURITY DEFINER functions: pin `search_path=public`, mark `STABLE` for readers.
- Never `GRANT` to `anon` unless the table is fully public.

## Authentication rules

- `supabase` client (browser) → user session, RLS applies.
- `requireSupabaseAuth` middleware → server-side user context, RLS applies.
- `supabaseAdmin` (service role, `client.server.ts`) → **only inside a handler**, via `await import(...)`. Never at module scope in a `.functions.ts` file. Only after an explicit role check.
- Bearer attach middleware must remain in `src/start.ts` `functionMiddleware` array.

## Storage rules

- All uploads via `createUpload` server fn → returns signed URL.
- All reads via `getSignedUrl` (never store public URLs).
- Derivative jobs enqueued by SQL function `enqueue_derivative_jobs(asset_id)`, not from the app.

## Multi-tenancy rules

- Never query a business table without going through RLS or an explicit `organization_id` check.
- Trigger `tg_set_organization_id` will auto-fill on insert — do not remove it.
- Cross-tenant admin work uses `supabaseAdmin` **after** `has_role(auth.uid(), 'superadmin')`.

## How to safely extend

1. Add module: create route + component + `.functions.ts` + register in `modules.tsx`.
2. Add table: run migration with tenant column, GRANT, RLS, triggers.
3. Add role capability: extend `org_has_role` calls, update `RBAC_AND_PERMISSIONS.md`.
4. Add secret: use `add_secret`. Never commit.
5. Add AI feature: proxy through `src/lib/ai-gateway.server.ts`. Default model Gemini 3 Flash.

## How to avoid breaking changes

- Do not touch `src/integrations/supabase/*` — auto-generated.
- Do not edit `src/routeTree.gen.ts`.
- Do not edit `.env` (managed).
- Do not import `client.server.ts` at module scope in shared files.
- Do not rename `organization_id` columns.
- Do not remove `wedding_invites` alias columns without a data migration.
- Do not hardcode colors (breaks light mode).
- Do not add a `beforeLoad` auth gate on a public route.

## Current limitations

- No custom transactional email.
- Storage is Supabase-only.
- No audit trail.
- No rate limits at app layer.
- No global search.
- Encoder worker for WebP/AVIF derivatives not deployed.

## Where to look next

- Missing feature? Check `PROJECT_STATUS.md` and `TODO.md`.
- New table? Read `CONTRIBUTING.md` "Adding a table".
- Auth question? `AUTHENTICATION.md` + `RBAC_AND_PERMISSIONS.md`.
- Deploying? `DEPLOYMENT.md` + `ENVIRONMENTS.md`.
