# Project Architecture

## Folder Layout

```
src/
├── routes/                        TanStack file-based routes
│   ├── __root.tsx                 App shell, head meta, error/notFound
│   ├── index.tsx                  Marketing homepage
│   ├── login.tsx / app.login.tsx  Auth entry
│   ├── reset-password.tsx         Password recovery
│   ├── app.*.tsx                  21 module routes under /app/*
│   └── api/public/                Public HTTP endpoints (webhooks, seed)
│       ├── seed-dev-admin.ts      Bootstrap super-admin (dev/test only)
│       └── seed-demo.ts           Demo data seed
├── components/
│   ├── ryzion-app/                21 module surfaces + shell + auth
│   ├── ryzion/                    Marketing (hero, nav, sections)
│   ├── ui/                        shadcn primitives (button, card, dialog…)
│   └── env-banner.tsx             DEV/STAGING banner (top-fixed)
├── lib/
│   ├── *.functions.ts             createServerFn RPC modules per domain
│   ├── *.server.ts                Server-only helpers (never client-imported)
│   ├── env.ts                     VITE_APP_ENV detection
│   ├── org.ts                     useOrganizations() hook + switcher
│   ├── storage-config.ts          MEDIA_BUCKET constant
│   ├── payments-guard.server.ts   assertPaymentEnv() live-key guard
│   ├── ai-gateway.server.ts       AI client
│   ├── error-capture.ts           SSR error trap
│   └── utils.ts                   cn() and misc
├── integrations/supabase/         AUTO-GENERATED — do not edit
│   ├── client.ts                  Browser client (publishable key)
│   ├── client.server.ts           supabaseAdmin (service role, server only)
│   ├── auth-middleware.ts         requireSupabaseAuth for server fns
│   ├── auth-attacher.ts           Bearer attach middleware
│   └── types.ts                   Generated DB types
├── hooks/
│   └── use-mobile.tsx             Viewport hook
├── styles.css                     Tailwind v4 + Operator design tokens
├── router.tsx                     Router factory (per-request QueryClient)
├── start.ts                       createStart config (middleware)
└── server.ts                      Cloudflare Worker fetch handler

supabase/migrations/               23 SQL files, chronological (2026-07-16 → 2026-07-18)
docs/                              (this folder)
```

## Why each folder

| Folder                       | Purpose                                                                                                   | Rules                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `src/routes/`                | The router owns file → URL mapping. Never create `src/pages/`.                                            | Dots in filenames become slashes. `app.crm.tsx` → `/app/crm`. |
| `src/routes/api/public/`     | External-caller HTTP endpoints (webhooks, cron). Auth is per-handler, not automatic.                      | Verify signatures inside the handler.                         |
| `src/components/ryzion-app/` | One `.tsx` per user-facing module. Wrapped by `<AppShell>` from `shell.tsx`.                              | Consume server fns via `useServerFn` + TanStack Query.        |
| `src/components/ui/`         | shadcn-generated primitives.                                                                              | Never hardcode colors — use tokens.                           |
| `src/lib/*.functions.ts`     | `createServerFn` handlers (`.middleware([requireSupabaseAuth])` + Zod validation). Client-safe to import. | Never import `client.server.ts` at module scope.              |
| `src/lib/*.server.ts`        | Server-only helpers (e.g. `admin-seed.server.ts`, `ai-gateway.server.ts`).                                | Filename-based import-protection blocks client bundling.      |
| `src/integrations/supabase/` | Generated clients + DB types.                                                                             | **Never edit.** Regenerates on migration.                     |

## Component Hierarchy

```
__root.tsx
 ├── <EnvBanner/>                    (DEV/STAGING only)
 ├── <RouterProvider><Outlet/></>    matched route
 │    ├── /                          Marketing sections
 │    ├── /login | /reset-password   Public auth pages
 │    ├── /app/*                     AppShell (sidebar, topbar, org switcher, theme toggle)
 │    │     └── Module surface       (crm.tsx, projects.tsx, …)
 │    └── /app/admin                 Platform admin (superadmin gate)
 └── ErrorBoundary + NotFoundComponent
```

## Route Hierarchy

- Public routes: `/`, `/login`, `/reset-password`, `/app/login`.
- Protected surface: everything under `/app/*` is gated at the component level via `supabase.auth.getSession()` + role checks (Supabase-managed `_authenticated/` layout is not used here because the project currently ships all `/app/*` routes SSR-off at the module level).
- API routes: `/api/public/seed-dev-admin`, `/api/public/seed-demo`.

## Shared Libraries

- **TanStack Query**: canonical read pattern via `useSuspenseQuery` + loader `ensureQueryData` when applicable; direct `useQuery` in module surfaces.
- **Radix + shadcn**: primitive components under `src/components/ui/`.
- **motion**: animation on marketing + a few dashboard cards.

## Hooks

- `useOrganizations()` — org list + active org + `setActive`.
- `use-mobile` — responsive viewport helper.
- `useServerFn` (TanStack) — bound to every server function call.

## Contexts

The project deliberately avoids global React context in favour of:

- TanStack Query cache (server state).
- `localStorage` for UI prefs (`ryzion.op.theme`, active org).
- Supabase session (single source of truth for identity).

## API Layer

Two shapes:

1. **Server functions** (`src/lib/*.functions.ts`) — typed RPC, bearer-attached, RLS-scoped. Used for all app-internal work.
2. **Server routes** (`src/routes/api/public/*`) — raw HTTP for webhooks and bootstrap. See `API_REFERENCE.md`.

## Storage Layer

- Single Supabase Storage bucket `ryzion-media` (private).
- Object keys prefixed with `org/{organization_id}/…` (planned enforcement in migration slice).
- Derivative pipeline via `storage_pipeline_jobs` + `enqueue_derivative_jobs()` SQL function.
- Tiering (`hot/warm/cold`) recorded in `storage_assets` + `storage_tier_rules`.
- Multi-provider adapter (B2/R2/Bunny) is **planned** — currently Supabase-only.

## Authentication Layer

Supabase Auth (email/password). Session persisted via `localStorage`. Bearer token attached to every server-fn call by `attachSupabaseAuth` in `src/start.ts`. See `AUTHENTICATION.md`.

## Database Layer

Postgres 15 (Supabase). 33 public tables, RLS enabled on every business table. Org membership is the tenancy boundary. See `DATABASE_ARCHITECTURE.md`.

## UI Layer

- **Operator design tokens** in `src/styles.css` — `--op-bg`, `--op-panel`, `--op-fg`, `--op-line`, `--op-brand`.
- Dark mode by default; light mode via `.op-scope > div:not(.dark)` remaps.
- Density toggle (`ryzion.op.density`) in `AppShell`.
