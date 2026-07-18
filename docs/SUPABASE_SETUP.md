# SUPABASE_SETUP

Supabase is managed by Lovable Cloud — no dashboard access, no manual project creation.

## What's already configured

- Postgres with 33 tables, RLS on all business tables.
- Auth: email/password (Google via `lovable.auth.signInWithOAuth`).
- `has_role`, `is_org_member`, `org_has_role`, `current_org`, `ensure_default_pipeline`, `enqueue_derivative_jobs` — all `SECURITY DEFINER` and intentional.
- Storage bucket `ryzion-media` (private, kept as fallback while B2 becomes primary).

## Before flipping production

- [ ] Auth → Enable **HIBP leaked password check** (`supabase--configure_auth password_hibp_enabled=true`).
- [ ] Auth → Confirm **email confirmations ON** for staging + prod.
- [ ] Auth → Set redirect URLs to include `https://app.ryzion.com/*` and `https://<vercel-preview>.vercel.app/*`.
- [ ] Backups → Enable daily backups (Pro tier) on prod project.
- [ ] Confirm all migrations replayed in order.

## Do NOT

- Edit `src/integrations/supabase/*.ts` (auto-generated).
- Recreate tables or RLS policies.
- Use `supabaseAdmin` for ordinary reads.
