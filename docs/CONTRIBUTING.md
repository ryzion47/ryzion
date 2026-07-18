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

```bash
bun install
bun run dev
```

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

- [ ] Migrations idempotent, RLS present, GRANTs present.
- [ ] Zod validation on every server-fn input.
- [ ] No hardcoded colors.
- [ ] Light/dark tested.
- [ ] Types pass (`tsgo`).
- [ ] Route-level head() has title + description + og:*.
