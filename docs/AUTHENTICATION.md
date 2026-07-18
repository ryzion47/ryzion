# Authentication

## Provider

Supabase Auth (email + password). Google/Apple/SAML are **planned**.

## Session

- JWT access token + refresh token stored in browser `localStorage` under `sb-<project>-auth-token`.
- `autoRefreshToken: true`, `persistSession: true` in `src/integrations/supabase/client.ts`.
- Server functions receive the bearer token via `attachSupabaseAuth` client-side middleware (registered in `src/start.ts`).

## Login Flow

```mermaid
sequenceDiagram
  participant U as User
  participant L as /login (LoginPage)
  participant SB as Supabase Auth
  participant DB as Postgres
  U->>L: enter email/password
  L->>SB: signInWithPassword
  SB-->>L: { session, user }
  L->>DB: select profiles + user_roles
  alt has role 'superadmin'
    L-->>U: redirect /app
  else onboarded_at IS NULL
    L-->>U: redirect /app/onboarding
  else
    L-->>U: redirect /app
  end
```

## Logout

`supabase.auth.signOut()` clears local session. "Sign out of all devices" (`scope: 'global'`) button is **planned**.

## Forgot / Reset Password

- Public routes: `/reset-password` (post-recovery-link handler).
- User requests recovery from login page → Supabase sends email → link goes to `/reset-password` → user sets new password.

## Email Verification

Not enforced yet (`configure_auth` pending).

## Remember Me

Session persists across tabs/reloads via `localStorage`. No explicit checkbox.

## Protected Routes

- Every `/app/*` component checks `supabase.auth.getSession()` on mount and redirects to `/login` on miss.
- Server functions using `.middleware([requireSupabaseAuth])` throw 401 without a bearer.

## Role Assignment

1. `handle_new_user()` trigger creates `profiles` on signup.
2. Onboarding wizard writes into `organizations` + `organization_members` + assigns org-role `owner`.
3. Platform superadmin (seeded from env) is inserted into `user_roles`.
4. Admin console (`/app/admin` Users tab) invites additional users and sets platform roles.

## Studio / Organization Assignment

- One user can belong to N organizations via `organization_members`.
- `profiles.current_organization_id` tracks active tenant.
- `useOrganizations()` hook (`src/lib/org.ts`) exposes list + switcher.
- Sidebar org switcher (in `shell.tsx`) writes back to `current_organization_id`.

## Superadmin Bootstrap

`POST /api/public/seed-dev-admin` runs `seedSuperAdminFromEnv()`:

- Refuses to run when `VITE_APP_ENV=production`.
- Uses `DEV_SUPER_ADMIN_EMAIL` + `DEV_SUPER_ADMIN_PASSWORD` secrets.
- Idempotent: updates password if user already exists.
- Assigns `user_roles.role = superadmin`.

## Rate Limiting

Not implemented at app layer. Supabase provides basic auth-endpoint throttling. App-level rate limit table is **planned**.
