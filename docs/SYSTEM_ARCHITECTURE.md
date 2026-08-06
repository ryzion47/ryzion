# System Architecture

## High-level

```mermaid
flowchart LR
  Browser["Browser (React 19 + TanStack Start)"]
  Worker["Cloudflare Worker (SSR + createServerFn)"]
  PG[("Supabase Postgres<br/>RLS org-scoped")]
  Auth["Supabase Auth<br/>(JWT, refresh)"]
  Storage[("Supabase Storage<br/>ryzion-media")]
  AI["AI Gateway<br/>(OpenRouter)"]
  Razorpay["Razorpay<br/>(env-gated)"]

  Browser -- "createServerFn RPC" --> Worker
  Browser -- "supabase-js (RLS user)" --> PG
  Browser -- "signInWithPassword" --> Auth
  Browser -- "signed URLs" --> Storage
  Worker -- "requireSupabaseAuth (RLS user)" --> PG
  Worker -- "supabaseAdmin (service role)" --> PG
  Worker -- "chat/completion" --> AI
  Worker -- "orders / webhooks" --> Razorpay
```

## Frontend

- **Vite 7 + React 19**, no CSR-only fallback — every route can SSR unless it opts out.
- **TanStack Router** file-based; `__root.tsx` owns head meta, error boundaries, and env banner.
- **TanStack Query** owns server-state cache; per-request `QueryClient` set up in `src/router.tsx`.
- Design tokens live in `src/styles.css`. All colors go through CSS variables so light/dark and density toggles work with zero component churn.

## Backend

- **TanStack Start** on **Cloudflare Workers** with `nodejs_compat`.
- Two entry points:
  - `createServerFn` — typed RPC. Every function chooses one of three clients: browser `supabase`, `requireSupabaseAuth.context.supabase` (RLS as user), or dynamically imported `supabaseAdmin`.
  - Server route file (`src/routes/api/public/*`) — raw HTTP for webhooks and bootstrap.

## Supabase

- Managed Postgres 15 with 33 public tables (see `DATABASE_ARCHITECTURE.md`).
- 8 database functions, all `SECURITY DEFINER` with pinned `search_path` (see security memory).
- One trigger: `tg_set_organization_id` on 22 tenant tables auto-populates the org column on insert.

## Storage

- Single bucket `ryzion-media` (private).
- Table `storage_assets` records logical file metadata (tier, mime, size, derivative status).
- Table `storage_pipeline_jobs` queues thumb/webp/avif derivative work.
- Table `storage_usage_daily` rolls up byte counts per org per day.

## Authentication

- Email/password via Supabase Auth.
- `handle_new_user()` trigger auto-creates a `profiles` row.
- Onboarding wizard populates `organizations` + `organization_members` on first login.
- Password reset via `/reset-password` (Supabase recovery link).
- HIBP + email verification are **planned**.

## AI

- All AI calls proxied through `src/lib/ai-gateway.server.ts` → AI Gateway.
- Default model: **Gemini 2.5 Flash (via OpenRouter)** (fast, cheap, adequate for CRM scoring, copy generation, builder AI).
- Generations logged to `builder_ai_generations`.

## Emails

- Only Supabase Auth transactional emails (signup confirm, magic link, recovery).
- Custom transactional email (invoice sent, invite created) is **planned**.

## Notifications

- In-app toast via `sonner` (client only).
- Push / email / webhook notification bus is **planned**.

## Analytics

- Route: `/app/analytics` (`analytics.tsx`) reads directly from `crm_leads`, `invoices`, `payments`, `storage_usage_daily`.
- No 3rd-party analytics SDK wired.

## Pricing & Promotions Architecture

- Centralized `src/lib/promotion.ts` handles all plan pricing, dynamic campaign eligibility check, discount evaluation, and lock logic.
- Calculates final price and applies custom launch campaign structures (e.g. Founding Member Launch).
- Integrates with checkout functions (e.g. `createInvitationOrder`) and billing ledger logic (`adminSubscriptionAction` & `adminGrantPurchase`).
- Subscriptions record billing tracking metrics: `promotion_id`, `original_price`, `discount`, `final_price`, `founder_status`, `price_lock_expiry`.

## Future integrations

- Storage adapter for Backblaze B2 / Cloudflare R2 / Bunny CDN.
- Redis or Postgres LISTEN/NOTIFY for job queue.
- SES / Resend for transactional email.
- Sentry-equivalent logging.

## Request lifecycle

```mermaid
sequenceDiagram
  participant U as User (browser)
  participant W as Worker (SSR)
  participant SB as Supabase (PG + Auth)
  U->>W: GET /app/crm
  W->>W: Route match + head() meta
  W-->>U: HTML shell + hydration payload
  U->>U: Hydrate, mount AppShell
  U->>SB: supabase.auth.getSession()
  U->>W: createServerFn getLeads()
  W->>W: attachSupabaseAuth (bearer)
  W->>SB: SELECT ... FROM crm_leads (RLS org-scoped)
  SB-->>W: rows
  W-->>U: JSON payload
  U->>U: Render Kanban
```
