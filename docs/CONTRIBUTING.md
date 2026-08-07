# Contributing

## Ground rules

1. **Never edit generated files**: `src/integrations/supabase/*`, `src/routeTree.gen.ts`, `.env`, `supabase/config.toml`.
2. **Migrations only via `supabase--migration`** — never hand-edit prior SQL files.
3. **File-based routing**: routes under `src/routes/`. Dots become slashes. No `src/pages/`.
4. **Server functions in `*.functions.ts`**. Server-only helpers in `*.server.ts`.
5. **Never import `client.server.ts` from a route or `.functions.ts` file at module scope** — always `await import(...)` inside a handler.
6. **All colors go through Operator tokens** in `src/styles.css`. No `text-white`, `bg-black`, hex literals in components.
7. **RLS is mandatory** on every business table. Every new table needs `GRANT` + policies in the same migration.
8. **Every new column that belongs to a tenant needs `organization_id UUID NOT NULL`** (or trigger auto-fill).

## Setup

This project uses **npm** — the lockfile is `package-lock.json`. Do not use bun or yarn.

```bash
npm install
npm run dev
```

## Quality gates

`.github/workflows/deploy.yml` runs these five steps, in this order. Run the same five locally
before pushing — if CI is flaky, run them locally and say so explicitly in the PR.

```bash
npm ci
npm run validate:migrations   # every migration parses against the real PostgreSQL grammar
npm run lint                  # eslint, ratcheted (see below)
npx tsc --noEmit              # must be 0 errors
npm run test                  # vitest
npm run build
```

**The lint budget is a ratchet.** `npm run lint` runs with `--max-warnings 541`, pinned to the
current `no-explicit-any` count. It fails on the 542nd. **Ratchet down, never up:** if your change
adds a warning, fix it rather than raising the cap; if you remove warnings, lower the number in
`package.json` to lock the gain in.

Type-check with `npx tsc --noEmit`. There is no `tsgo` command in this repo.

## Schema changes

Read [supabase/maintenance/RUNBOOK.md](../supabase/maintenance/RUNBOOK.md) first. It covers
applying migrations, reconciling CLI history, and rebuilding an environment from scratch.

- `npm run validate:migrations` parses every file, but **SQL parsing cannot catch PL/pgSQL body
  errors.** Test anything with a function body against a throwaway `postgres:17-alpine` container,
  not by reading it.
- Two migrations must never share a version prefix — `schema_migrations.version` is the primary
  key, so a duplicate silently collapses to one history row and breaks `db push`. Check with:
  ```bash
  ls supabase/migrations/*.sql | xargs -n1 basename | cut -d_ -f1 | sort | uniq -d
  ```
- `supabase/maintenance/05-REBUILD-from-scratch.sql` is **generated**. Never hand-edit it;
  regenerate with `node src/scripts/build_rebuild_sql.mjs`.
- `src/scripts/` is gitignored, so committing anything there needs `git add -f`. Prettier's CLI
  skips gitignored files but `eslint-plugin-prettier` still formats them, so lint can fail on a
  file `prettier --check` calls clean. Fix those by hand.

## Adding a module

1. Create `src/routes/app.<name>.tsx` (route + head).
2. Create `src/components/ryzion-app/<name>.tsx` (component wrapped in `<AppShell>`).
3. Create `src/lib/<name>.functions.ts` (server fns with Zod + `requireSupabaseAuth`).
4. Register in `src/components/ryzion-app/modules.tsx` (sidebar entry + role gate).
5. Add head meta + description.

## Adding a table

Use `supabase--migration` with SQL that:

```sql
CREATE TABLE public.<t>(
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ...
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.<t> TO authenticated;
GRANT ALL ON public.<t> TO service_role;
ALTER TABLE public.<t> ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org read" ON public.<t> FOR SELECT TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id));
CREATE POLICY "org write" ON public.<t> FOR ALL TO authenticated
  USING (public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (public.is_org_member(auth.uid(), organization_id));
CREATE TRIGGER set_org BEFORE INSERT ON public.<t>
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();
CREATE TRIGGER touch BEFORE UPDATE ON public.<t>
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
```

## Naming conventions

- Files: kebab-case (`crm-leads.tsx`) or dot-nested (`app.crm.tsx`).
- Components: PascalCase.
- Server functions: camelCase verbs (`listLeads`, `createInvoice`).
- SQL identifiers: snake_case, singular table names discouraged (use plural).

## PR checklist

- [ ] Migrations idempotent, RLS present, **GRANTs present** (two migrations have shipped tables
      with policies and no grants — every read then fails with `42501`).
- [ ] Zod validation on every server-fn input.
- [ ] New server functions are on `requireSupabaseAuth`. Only use
      `requireSupabaseAuthAllowExpired` if a locked-out user genuinely needs the route to pay —
      `src/tests/subscription.wiring.test.ts` will fail otherwise.
- [ ] Limits and gating enforced **server-side**. A client-side check is not a check.
- [ ] No hardcoded colors.
- [ ] Light/dark tested.
- [ ] `npx tsc --noEmit` is 0 errors.
- [ ] `npm run lint` passes and the warning budget did not go up.
- [ ] `npm run test` passes.
- [ ] Route-level head() has title + description + og:*.
