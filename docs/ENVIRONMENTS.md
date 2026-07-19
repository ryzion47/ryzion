# Environments

> Consolidates the earlier `/ENVIRONMENTS.md` promotion runbook. Kept here as the canonical copy.

## Overview

| Env               | Purpose                                 | `VITE_APP_ENV` | Razorpay     | Data          |
| ----------------- | --------------------------------------- | -------------- | ------------ | ------------- |
| Development       | Daily building, breaking changes, seeds | `development`  | `rzp_test_*` | Throwaway     |
| Testing / Staging | Beta testers, QA, dry-runs              | `staging`      | `rzp_test_*` | Test personas |
| Production        | Real customers                          | `production`   | `rzp_live_*` | Real          |

Each environment project owns its **own** database, auth users, storage buckets, secrets. Nothing is shared.

## Env Banner

Fixed banner at top of app:

- **Red** = DEVELOPMENT
- **Orange** = STAGING
- **Hidden** = PRODUCTION

Body top-padding auto-set by `src/components/env-banner.tsx`.

## Differences

| Concern       | Dev          | Staging | Prod        |
| ------------- | ------------ | ------- | ----------- |
| Backups       | none         | none    | daily       |
| Email confirm | off          | on      | on          |
| Seed endpoint | on           | on      | **refuses** |
| Razorpay      | test         | test    | live        |
| AI limits     | unrestricted | soft    | per-plan    |

## Secrets per env

Set separately per project via `add_secret`. See `DEPLOYMENT.md` matrix.

## Storage

- Dev: `ryzion-media` in dev Supabase.
- Staging: `ryzion-media` in staging Supabase.
- Prod: `ryzion-media` in prod Supabase.

Zero cross-env sharing.

## Database

Each env has its own Postgres. Migrations replayed in filename order when promoting.

## Authentication

Each env has its own `auth.users`. Users never carry across.

## Deployment

Publish per-project. Custom domain per env:

- Dev: `dev.ryzion.app` (optional)
- Staging: `staging.ryzion.app`
- Prod: `app.ryzion.app`

## Promotion workflow

```
build in DEV  →  remix code to STAGING  →  replay migrations  →  QA  →  remix to PROD  →  replay migrations
```

Only code + schema promote. Never data.

## Sanity check before flipping to prod

See checklist in `DEPLOYMENT.md`.
