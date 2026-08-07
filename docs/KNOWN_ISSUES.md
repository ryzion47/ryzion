# Known Issues

## Bugs

- **CRM Kanban empty state**: when a stage has zero leads, its column does not render (drop target missing).
- **Gallery**: reads always fetch original files — WebP/AVIF derivatives are queued but not served because the encoder worker isn't deployed.
- **Signed-URL TTL** currently 1h; too long for a private bucket. Reduce to 15 min.
- **Some server fns rethrow raw Postgres errors** (`onboarding.functions.ts`, `crm.functions.ts`) — client sees `duplicate key value violates unique constraint` verbatim.
- **wedding_invites** retains alias columns for backward compat — new code should write to the generic columns but old rows exist without them.

- **`public.user_roles` has SELECT policies and no INSERT policy.** Any write through a
  user-scoped client is silently refused by RLS. `completeOnboarding` now uses the service-role
  client and checks the error, but the policy gap remains — audit any other code path that tries
  to write `user_roles` through `context.supabase`.
- **Two migrations shipped tables with RLS policies and zero GRANTs** (`superadmin_tables`,
  the six module-override tables). Both are fixed, but the pattern recurs — check
  `ungranted_table` in `00-CHECK-schema-state.sql` after adding tables.

## Missing validations

- `admin-users.createUser`: no server-side validation that the invited email domain is allowed by org policy.
- `builder.generateSection`: AI-generated content stored without length cap.
- `marketplace.requestQuote`: brief field length not capped.

## Missing tests

- Vitest suite exists: 12 files, 81 tests (`npx vitest run`). Coverage is uneven — the suite is
  strongest where a regression already bit us (signup RLS, gallery traversal, subscription gating)
  and thinnest everywhere else.
- Storage upload / signed URL / derivative queue path has no integration test.
- No component-render tests. There is no jsdom or testing-library dependency, so wizard steps and
  other multi-step UI can only be verified by driving a real browser.

## Temporary code

- Blanket CSS remap in `src/styles.css` under `.op-scope > div:not(.dark)` — should be replaced by per-component token usage once every module surface is audited.
- `KpiCard` sparkline hardcodes brand hex `#5B7FFF` instead of a token because of Webkit SVG `stop-color` var quirks.
- `env-banner.tsx` mutates `document.body.style.paddingTop` on mount — brittle if another component also writes to body padding.

## Dead / unused code

- `src/components/ryzion-app/preview-banner.tsx` was created for mock surfaces early on. Currently only imported in a couple of places; audit whether it should be removed or promoted to a shared primitive.

## Broken links

- None known in generated markdown.

## TODO / FIXME comments

Grep results for `TODO`/`FIXME` in the codebase currently return only license and 3rd-party references — no in-source TODO markers were added by feature code.

## Potential bugs

- `attachSupabaseAuth` calls `supabase.auth.getSession()` client-side on every server-fn call — a rapid burst of concurrent RPC could hit Supabase auth-endpoint rate limits.
- `handle_new_user()` trigger does not backfill `current_organization_id`; the onboarding wizard is expected to set it. If a user signs up but never completes onboarding, they have no active org and `current_org()` returns NULL, which makes RLS deny everything (intentional but no user-facing message explains it).
- Storage tiering columns (`tier`) are set but no worker demotes rows across tiers on schedule.
