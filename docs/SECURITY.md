# Security

Consolidates `/SECURITY.md` and expands with the current audit.

## Authentication

- Supabase Auth (bcrypt password hashing managed by Supabase).
- JWT access tokens (1h) + refresh tokens.
- Bearer attached to every server-fn call via `attachSupabaseAuth`.
- **Planned**: HIBP leaked-password check, email verification on protected routes, `/forgot-password` public route + rate limit.

## Authorization

- Platform roles in `user_roles` (SECURITY DEFINER `has_role`).
- Org roles in `organization_members` (SECURITY DEFINER `org_has_role`, `is_org_member`).
- All privileged server functions verify role **before** loading `supabaseAdmin`.

## JWT

- HS256, signed by Supabase.
- Server functions never trust the JWT alone — they revalidate via `context.supabase.auth.getUser()` inside `requireSupabaseAuth` middleware.

## RLS

- Enabled on every business table.
- Standard pattern:
  ```sql
  USING (public.is_org_member(auth.uid(), organization_id))
  ```
- `user_roles` read via `has_role` only.
- `storage_pipeline_jobs` — user reads only for own assets; workers use service role.

## Rate Limiting

- **Not implemented at app layer.** Supabase throttles auth endpoints.
- Planned: dedicated `rate_limits` table + guard on `reset-password`, `invite`, `ai.chat`, `admin-users.createUser`.

## CSRF

- Same-origin server-fn RPC + bearer in `Authorization` header (not cookies) → CSRF not applicable for RPC.
- Public webhooks verify HMAC signature; no cookie auth.

## XSS

- React auto-escapes. No `dangerouslySetInnerHTML` in the app codebase.
- Builder-rendered HTML from AI generation is stored as structured JSON, not raw HTML → no injection surface.

## SQL Injection

- Never string-concatenated SQL. All queries go through supabase-js parameterization.
- SECURITY DEFINER functions use pinned `search_path=public` and typed params.

## Storage Security

- Bucket `ryzion-media` is private.
- All GET/PUT use signed URLs with short TTL.
- RLS on `storage_assets` enforces org isolation.
- Object-key prefix `org/{organization_id}/` **planned** (currently keys are unstructured but rows are still RLS-scoped).

## Secrets

- Service role key never leaves the server. Verified: no static import of `client.server.ts` from route files at module scope.
- `VITE_*` prefix reserved for public config.
- Razorpay live keys gated behind `assertPaymentEnv()` in `src/lib/payments-guard.server.ts`.

## Password Hashing

Managed by Supabase Auth (bcrypt).

## Cookies

App does not set application cookies. Supabase Auth uses `localStorage` (session) — no cookies.

## Audit Logs

**Not implemented.** Planned: `audit_events` table + triggers on `invoices`, `payments`, `user_roles`, `organization_members`.

## Known SECURITY DEFINER exemptions

Intentional, must remain callable by `authenticated`:
- `has_role`, `is_org_member`, `org_has_role`, `current_org`
- `ensure_default_pipeline`, `enqueue_derivative_jobs`
- `handle_new_user`, `tg_set_organization_id`, `tg_touch_updated_at`

## Open before production

1. HIBP + email verify + rate limits.
2. Object-key prefix by org.
3. Audit trail table + triggers.
4. Error-shape sanitization (no raw Postgres errors to client).
5. Signed URL TTL ≤ 15 minutes.
