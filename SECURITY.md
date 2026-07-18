# Ryzion — Security Audit & Controls

Reference document. Findings below are what a review of the codebase +
schema surfaced on the day the org refactor started. Items marked ✅ are
already correct; ⚠ need to land in the follow-up slices.

## 1. Authentication

- ✅ Supabase Auth handles password hashing, session refresh, and JWT
  signing.
- ✅ Bearer token attached to every server-fn call via
  `functionMiddleware` in `src/start.ts`.
- ✅ `_authenticated/route.tsx` is integration-managed (`ssr:false`).
- ⚠ Password HIBP check not yet enabled — set via `supabase--configure_auth`.
- ⚠ No `/forgot-password` or `/reset-password` public routes yet.
- ⚠ Email verification not enforced on protected routes.
- ⚠ No app-level rate limit table for sensitive server fns (reset
  password, invite send, AI generate).

## 2. Authorization

- ✅ Platform roles isolated in `user_roles` table (never on `profiles`).
- ✅ `has_role()` is SECURITY DEFINER, non-recursive.
- ⚠ Every business table is currently scoped to `owner_id = auth.uid()`.
  After the org migration, RLS switches to
  `organization_id = current_org() AND is_org_member(auth.uid(), organization_id)`.
  Role-gated writes use `org_has_role()`.
- ⚠ No centralized capability map in code. `src/lib/permissions.ts` to
  be added in the code-sweep slice.

## 3. Multi-tenancy

- ⚠ **Current risk**: business rows carry only `owner_id`. If two users
  from the same studio share data today, they do so via app-level
  filters, not RLS. This is fine while owner==tenant, but blocks
  team accounts.
- ⚠ Post-migration: `organization_id` NOT NULL on every tenant table,
  RLS scoped to org, no cross-tenant reads possible.
- ⚠ Storage: `storage_assets.object_key` will be prefixed with
  `org/{organization_id}/…` so a leaked signed URL cannot enumerate
  other tenants.

## 4. Data at rest

- ✅ Supabase-managed encryption at rest.
- ✅ Service role key never in client bundle (verified: no import of
  `client.server` from route files at module scope).
- ⚠ Storage adapter (later slice) must never write provider credentials
  to `organizations.storage_config`. Credentials live in env only.

## 5. Data in transit

- ✅ HTTPS everywhere (Lovable hosting).
- ✅ Server fns are same-origin RPC.
- ✅ Webhooks (`/api/public/*`) verify HMAC before privileged writes.

## 6. Input validation

- ✅ Every server fn uses Zod via `.inputValidator()` where user input
  reaches the DB (spot-checked: `onboarding.functions.ts`,
  `crm.functions.ts`, `builder.functions.ts`).
- ⚠ AI-generated content going into DB (`builder_ai_generations`) needs
  a length cap before storage — add in AI slice.

## 7. RLS coverage

Every business table currently has RLS enabled with at least one policy.
The upcoming migration rewrites those policies against org membership
instead of `owner_id`.

Tables that need special handling:
- `user_roles` — read allowed via `has_role()` only.
- `organizations`, `organization_members` (new) — read allowed only to
  members; write allowed only to owners/admins of the same org.
- `storage_pipeline_jobs` — worker service uses service_role; users read
  jobs for their own assets only.

## 8. Secrets

- `LOVABLE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`,
  `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` — server-only.
- No `VITE_*` variable contains a service key. Verified in `.env`.
- Razorpay live keys gated behind `assertPaymentEnv()` in
  `payments-guard.server.ts`.

## 9. Known SECURITY DEFINER exemptions (memory)

Kept intentionally: `has_role`, `ensure_default_pipeline`,
`enqueue_derivative_jobs`. New helpers `current_org`, `is_org_member`,
`org_has_role` will follow the same pattern (STABLE, `search_path=public`,
scoped queries only).

## 10. Audit trail

- ⚠ No global audit table yet. Later slice adds
  `audit_events(id, org_id, actor_user_id, action, entity, entity_id,
   before jsonb, after jsonb, created_at)` populated by triggers on
  sensitive tables (invoices, payments, roles, org membership).

## 11. Error handling

- ✅ `errorComponent` + `notFoundComponent` on `__root.tsx`.
- ✅ `reportLovableError` funnels boundary errors to Lovable logs.
- ⚠ Some server fns leak Postgres error messages verbatim to the UI
  (`throw pErr` in `onboarding.functions.ts`). To fix: wrap and return
  `{ ok:false, code, message }` shape.

## 12. Open before production

1. Password HIBP + email verify + `/reset-password` route.
2. Org migration + RLS rewrite (this is the biggest single risk).
3. Rate-limit table + guard on 6–8 sensitive server fns.
4. Storage key prefixing by org.
5. Audit trail table + triggers on invoices/payments/roles.
6. Error-shape sanitization pass.
