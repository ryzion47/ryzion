# Ryzion — Environments (Dev / Staging / Production)

Three isolated Lovable projects. Zero data mixing. This doc is the promotion runbook.

## 1. Projects

| Env         | Purpose                          | VITE_APP_ENV  | Razorpay keys        | Data          |
| ----------- | -------------------------------- | ------------- | -------------------- | ------------- |
| Development | Daily building, seeds, breaking  | `development` | `rzp_test_...`       | Throwaway     |
| Staging     | Beta testers, QA, dry-runs       | `staging`     | `rzp_test_...`       | Test personas |
| Production  | Real paying customers only       | `production`  | `rzp_live_...`       | Real          |

Each Lovable project has its **own database, auth users, storage buckets, secrets**. Nothing is shared. This is enforced by remixing, not by branches.

## 2. First-time setup

1. Keep this project as **Development**. In `.env`, ensure `VITE_APP_ENV="development"`.
2. **Remix this project → `ryzion-staging`.** Fresh empty DB.
   - Open new project → `.env` → set `VITE_APP_ENV="staging"`.
   - Add Razorpay TEST keys as secrets (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`).
   - Publish → connect `staging.ryzion.app` in Project settings → Domains.
3. **Remix again → `ryzion-prod`** when ready to launch.
   - `VITE_APP_ENV="production"`.
   - Add Razorpay LIVE keys.
   - Connect `app.ryzion.app`.

The env banner at the top of every screen turns:
- **Red** = DEVELOPMENT
- **Orange** = STAGING
- **Hidden** = PRODUCTION

## 3. Promotion workflow

```
build in DEV  →  remix/copy code to STAGING  →  QA passes  →  copy to PROD
```

Two things move between environments: **code** and **migrations**. Never data.

### Code
Remixing copies the whole codebase. For ongoing changes, mirror the file edits by hand or use GitHub sync per project.

### Migrations
All schema is under `supabase/migrations/*.sql`. To promote:

1. In staging/prod project, open the SQL editor (Cloud → Advanced).
2. Run each new migration file in order (by filename timestamp).
3. New migrations added after this doc live only in the DEV project until promoted.

The generated `src/integrations/supabase/types.ts` will regenerate automatically after each migration runs.

### Data — NEVER promoted
- Users, invoices, leads, invitations stay in the environment they were created in.
- Seed data belongs in DEV only. Use the `is_demo` column pattern for anything you want cleanable.

## 4. Secrets per environment

Set separately in each Lovable project (Cloud → Secrets):

| Secret                    | Dev            | Staging        | Prod           |
| ------------------------- | -------------- | -------------- | -------------- |
| `RAZORPAY_KEY_ID`         | `rzp_test_...` | `rzp_test_...` | `rzp_live_...` |
| `RAZORPAY_KEY_SECRET`     | test           | test           | live           |
| `LOVABLE_API_KEY`         | auto           | auto           | auto           |
| Cloudinary / R2 buckets   | `-dev`         | `-staging`     | `-prod`        |

`src/lib/payments-guard.server.ts` blocks live keys anywhere except production at runtime.

## 5. Backups

Enable daily backups **only on production** (Cloud → Advanced → Backups). Dev and staging are disposable.

## 6. Sanity checklist before flipping VITE_APP_ENV to `production`

- [ ] All migrations replayed
- [ ] Razorpay LIVE keys set
- [ ] Custom domain connected & SSL green
- [ ] Auth providers configured (Google OAuth callback URL matches prod domain)
- [ ] `is_demo` rows purged
- [ ] Backup job enabled
- [ ] Env banner is hidden (visual confirmation VITE_APP_ENV="production")
