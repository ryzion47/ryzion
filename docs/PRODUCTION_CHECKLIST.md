# PRODUCTION_CHECKLIST

## Build

- [ ] `bun run build` → 0 errors, 0 TS errors
- [ ] `eslint` → 0 errors
- [ ] Bundle size within budget (main < 500 kB gzip)

## Env

- [ ] All keys from `ENVIRONMENT_VARIABLES.md` set in Vercel prod scope
- [ ] `VITE_APP_ENV=production` → env banner hidden
- [ ] `STORAGE_PROVIDER=b2`, prod bucket wired
- [ ] Razorpay live keys present, `assertPaymentEnv()` unblocks

## Auth

- [ ] Login (email + Google) works
- [ ] Forgot password → email → `/reset-password` works
- [ ] Email verification enforced
- [ ] Platform Super Admin login works with prod email
- [ ] Demo accounts (if kept) login clean
- [ ] Session persists across refresh, expires cleanly on sign-out

## Data

- [ ] All 23 migrations replayed
- [ ] Seed data present (super admin, default pipeline)
- [ ] RLS enabled on every business table
- [ ] `has_role` / `is_org_member` callable by authenticated

## Storage

- [ ] Upload avatar → object lands under `org/{id}/avatars/…` in B2
- [ ] Signed GET URL expires in ≤15 min
- [ ] Bucket is private (public access denied)
- [ ] Gallery + contracts upload/download works end-to-end

## Feature smoke

- [ ] Dashboard renders
- [ ] CRM: create lead, drag stages, delete
- [ ] Gallery: upload, view, delete
- [ ] Invitations: create, publish, RSVP
- [ ] Builder: add section, publish, fullscreen preview
- [ ] Admin → Users: create, invite, suspend, reset password
- [ ] Settings: theme toggle, org switcher

## Infra

- [ ] Cloudflare proxy ON, SSL Full (strict)
- [ ] HSTS header served
- [ ] `/api/*` bypasses cache
- [ ] Custom domain live, redirects `www` → apex (or vice versa)

## Observability

- [ ] Vercel Analytics on
- [ ] Server function logs accessible
- [ ] Supabase logs monitored
