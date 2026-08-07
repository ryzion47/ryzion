# Ryzion — The Operating System for the Event Industry

> Studio-grade software for wedding planners, event studios, photographers, decorators, and every business that runs live events. One platform for CRM, projects, invitations, galleries, finance, storage, marketplace, and AI copilots.

**Status:** Beta — Production readiness ~60% (see `PROJECT_STATUS.md`).

---

## Overview

Ryzion consolidates the fragmented stack of tools event businesses juggle (CRM in a spreadsheet, invoicing in Word, galleries on Google Drive, invitations on Canva) into a single multi-tenant SaaS platform. It ships 21 first-class modules bound by a shared organization/role model, a tiered storage pipeline, and an AI-backed copilot.

`[SCREENSHOT: dashboard]` `[SCREENSHOT: crm]` `[SCREENSHOT: builder]`

## Problem

- Event studios run 8–12 disjoint SaaS subscriptions per business.
- Client data, invoices, and media are spread across tools with no single source of truth.
- Media storage (raw + edited galleries) is the single largest recurring cost and lives on Drive/Dropbox with no lifecycle rules.
- Wedding-only tools force non-wedding event businesses (corporate, birthdays, festivals) to hack workflows.

## Solution

Ryzion is a **multi-tenant, org-scoped OS** with:

- One login → many organizations (studios, agencies, freelancers).
- 25 event types (weddings included) — never wedding-only in copy or data model.
- 21 modules built on a shared design system, permission model, and storage pipeline.
- Tiered storage (Hot / Warm / Cold) with WebP/AVIF derivative jobs.
- AI copilots on OpenRouter AI Gateway (Gemini 2.5 Flash by default) for content, scoring, and drafting.

## Key Features

| Module                                      | Path                 | State                  |
| ------------------------------------------- | -------------------- | ---------------------- |
| Dashboard                                   | `/app`               | Live                   |
| CRM (Kanban leads + pipelines + AI scoring) | `/app/crm`           | Live                   |
| Projects                                    | `/app/projects`      | Live                   |
| Tasks                                       | `/app/tasks`         | Live                   |
| Calendar                                    | `/app/calendar`      | Live                   |
| Team + attendance                           | `/app/team`          | Live                   |
| Gallery + albums                            | `/app/gallery`       | Live                   |
| Storage (multi-tier + jobs)                 | `/app/storage`       | Live                   |
| Website Builder (21 sections, cream/gold)   | `/app/builder`       | Live                   |
| Invitations                                 | `/app/invites`       | Live                   |
| Guest Portal                                | `/app/guest`         | Live                   |
| Client Portal                               | `/app/client-portal` | Live                   |
| Vendor Portal                               | `/app/vendor`        | Live                   |
| Marketplace (vendor quotes)                 | `/app/marketplace`   | Live                   |
| Finance (invoices, payments)                | `/app/finance`       | Live                   |
| Analytics                                   | `/app/analytics`     | Live                   |
| AI Copilot                                  | `/app/ai`            | Live                   |
| Settings                                    | `/app/settings`      | Live                   |
| Platform Admin                              | `/app/admin`         | Live (superadmin only) |
| Onboarding wizard                           | `/app/onboarding`    | Live                   |
| Marketing site                              | `/`                  | Live                   |

## Architecture (high level)

```
Browser (React 19 + TanStack Start)
   │
   │  RPC (createServerFn) + REST (/api/public/*)
   ▼
TanStack Start Server (Cloudflare Worker, nodejs_compat)
   │
   ├─ Supabase Postgres (RLS, org-scoped)
   ├─ Supabase Auth (JWT, HIBP planned)
   ├─ Supabase Storage (`ryzion-media` bucket)
   └─ AI Gateway (OpenRouter)
```

See `SYSTEM_ARCHITECTURE.md` for full diagrams.

## Technology Stack

- **Runtime**: React 19, TanStack Start v1, TanStack Router v1, TanStack Query v5, Vite 7, Cloudflare Workers (nodejs_compat).
- **Styling**: Tailwind CSS v4 (native `@import`), custom Operator design token system in `src/styles.css`.
- **UI**: Radix UI primitives, `lucide-react`, `motion` (Framer Motion), shadcn-style local components.
- **Backend**: Supabase (Postgres 15 + Auth + Storage), file-based server functions (`*.functions.ts`) and server-only helpers (`*.server.ts`).
- **AI**: AI Gateway via `ai` SDK + `@ai-sdk/openai-compatible`.
- **Payments**: Razorpay (env-gated).

## Folder Structure (top-level)

```
/                       root config (vite, tsconfig, package.json, eslint)
/docs                   ← this documentation
/supabase/migrations    all SQL migrations (23 files, chronological)
/src
  /routes               TanStack file-based routes (page + api/public/*)
  /components/ryzion-app  module components (21 surfaces)
  /components/ryzion      marketing surfaces
  /components/ui          shadcn-style primitives
  /lib                    server functions (*.functions.ts) + helpers
  /integrations/supabase  generated clients (do not edit)
  /hooks                  React hooks
  styles.css              Tailwind v4 + Operator tokens
  router.tsx / start.ts / server.ts   framework bootstrap
```

See `PROJECT_ARCHITECTURE.md` for full breakdown.

## Getting Started

### Prerequisites

- Bun or Node 20+
- Access to a Supabase project

### Install

```bash
npm install
```

### Environment Variables

Copy the auto-managed `.env`. Required:

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
VITE_APP_ENV=development     # development | staging | production
```

Server-side secrets (set via your hosting provider, never committed): `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `OPENROUTER_API_KEY`, `DEV_SUPER_ADMIN_EMAIL`, `DEV_SUPER_ADMIN_PASSWORD`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.

### Development

```bash
npm run dev          # vite dev at http://localhost:3000
```

### Production build

```bash
npm run build
```

### Bootstrap the first super-admin

```bash
curl -X POST https://<preview-url>/api/public/seed-dev-admin
```

## Deployment

Three deployment environments: `ryzion-dev`, `ryzion-staging`, `ryzion-prod`. See `DEPLOYMENT.md` + `ENVIRONMENTS.md`.

## Commands / Scripts

| Command                       | Purpose                                        |
| ----------------------------- | ---------------------------------------------- |
| `npm run dev`                 | Vite dev server (http://localhost:3000)        |
| `npm run build`               | Production build                               |
| `npm run build:dev`           | Dev-mode build (used by prerender)             |
| `npm run lint`                | ESLint — ratcheted, see CONTRIBUTING.md        |
| `npm run format`              | Prettier                                       |
| `npm run test`                | Vitest                                         |
| `npm run validate:migrations` | Parse every migration against the real grammar |
| `npx tsc --noEmit`            | Type-check (there is no `tsgo` command)        |

## Contributing

See `CONTRIBUTING.md`. The short version: everything lives under `/src/routes/` (file-based), server functions in `*.functions.ts`, SQL under `/supabase/migrations/`, never edit generated files.

## Roadmap

See `ROADMAP.md`.

## License

Proprietary. © Ryzion. All rights reserved.

## Credits

Built on TanStack Start + Supabase + Radix UI + shadcn/ui.
