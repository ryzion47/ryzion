# Ryzion — Architecture (Event Business OS)

Status: **planning doc, pre-implementation**. This is the north star for the
Wedding → Event refactor and the org-layer rollout. Nothing in this file is
"done" until the matching migration + code lands.

## 1. Product framing

Ryzion is an **Event Business Operating System**. Weddings are one event
category among many (birthday, corporate, conference, exhibition, concert,
festival, religious, sports, private party, launch, awards, fashion show,
workshop, seminar, networking, graduation, school, college, baby shower,
anniversary, engagement, retirement, housewarming, custom).

Wedding workflows keep working as `event_type = 'wedding'` — that is the
whole backward-compatibility contract.

## 2. Tenancy model

Three levels, in order of authority:

1. **Platform** — Ryzion itself. `superadmin`, `platform_admin` roles live
   here. No `organization_id`.
2. **Organization** (new) — the tenant boundary. Every business-domain row
   carries `organization_id`. Studios collapse into an org's _brands_ /
   _studios_ child concept later; for now the org replaces the implicit
   "one owner = one tenant" model.
3. **User** — belongs to zero or more organizations via
   `organization_members`, each with a role scoped to that org.

Data isolation rule: **every tenant row filters by
`organization_id = current_org()`** in RLS. `owner_id` is preserved as
"who created the row" — never as the auth boundary.

### Current-org selection

- `profiles.current_organization_id` — the user's active org.
- SECURITY DEFINER function `public.current_org()` reads it once per
  statement.
- Switching org = update the profile column + `router.invalidate()` +
  `queryClient.clear()`.

### RLS shape (canonical)

```sql
-- Read: any member of the org
create policy "org members read leads"
on public.crm_leads for select to authenticated
using (organization_id = public.current_org()
       and public.is_org_member(auth.uid(), organization_id));

-- Write: role-gated within the org
create policy "org staff write leads"
on public.crm_leads for insert to authenticated
with check (organization_id = public.current_org()
            and public.org_has_role(auth.uid(), organization_id,
                array['owner','manager','sales','staff']));
```

Two SECURITY DEFINER helpers keep RLS non-recursive:
`is_org_member(uid, org)` and `org_has_role(uid, org, roles[])`.

## 3. Authentication

Supabase Auth (email + password today; Google added in a later slice).
Session lives in `localStorage`; SSR-safe because the `_authenticated`
gate is `ssr: false`. Bearer token attached to every server fn via the
generated `functionMiddleware` in `src/start.ts`.

To ship in the auth-hardening slice (next after terminology + org):

| Concern            | Where                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Forgot password    | `/forgot-password` route + `resetPasswordForEmail`                                                                                   |
| Reset password     | `/reset-password` route, reads `type=recovery`                                                                                       |
| Email verification | `emailRedirectTo` in `signUp`, gate on `email_confirmed_at`                                                                          |
| Remember me        | Supabase persists sessions by default; expose the toggle in UI copy                                                                  |
| Logout all devices | `supabase.auth.signOut({ scope: 'global' })`                                                                                         |
| Rate limits        | `supabase.configure_auth` `rate_limit_email_sent`; app-level throttle on server fns via a `rate_limit` table keyed by (user, action) |
| Brute force        | Supabase Auth handles login attempts; we add lockout UX after N failed resets                                                        |
| Password strength  | `password_hibp_enabled: true`                                                                                                        |

CSRF: server functions are same-origin RPC — the router enforces
same-origin by design. Webhooks (`/api/public/*`) verify HMAC.

## 4. Authorization

**Two-layer**:

1. **Platform roles** (`user_roles` table, existing): `superadmin`,
   `platform_admin`. `has_role(uid, role)` unchanged.
2. **Org roles** (`organization_members.role`, new enum):
   `owner`, `admin`, `manager`, `sales`, `marketing`, `finance`,
   `support`, `photographer`, `videographer`, `editor`, `freelancer`,
   `employee`, `client`, `guest`.

Permission checks in code go through **one helper**:

```ts
// src/lib/permissions.ts (client-safe types)
export type OrgRole = /* ... */;
export const CAPABILITIES: Record<Capability, OrgRole[]> = {
  'leads.write': ['owner','admin','manager','sales'],
  'finance.read': ['owner','admin','finance'],
  // ...
};
```

Server-side, the same map is enforced by `org_has_role()` in RLS. No
component checks role strings inline.

## 5. Folder structure (target)

```
src/
  routes/                  # TanStack file routes
    _authenticated/        # ssr:false, integration-managed
    api/public/            # webhooks, cron
  components/
    ryzion-app/            # existing workspace UI (unchanged shape)
    ryzion/                # marketing site
    ui/                    # shadcn primitives
  lib/
    *.functions.ts         # createServerFn — client-safe imports
    *.server.ts            # server-only helpers, service-role
    permissions.ts         # capability → role map (shared)
    org.ts                 # current-org helpers (client)
    env.ts                 # runtime env
    storage/               # NEW — provider abstraction (later slice)
      index.ts             # StorageProvider interface
      r2.ts | b2.ts | s3.ts | spaces.ts | minio.ts
      supabase.ts          # current adapter, kept for dev
  integrations/supabase/   # generated — do not edit
  styles.css
```

Rules already enforced by the template:

- `.server.ts` files: never imported from client.
- `.functions.ts` files: imports must be client-safe; load `client.server`
  inside handler with `await import(...)`.

## 6. Storage abstraction (deferred slice)

Interface:

```ts
export interface StorageProvider {
  put(key: string, body: Blob | ArrayBuffer, opts?: PutOpts): Promise<void>;
  signedUrl(key: string, ttl: number): Promise<string>;
  delete(key: string): Promise<void>;
  head(key: string): Promise<{ size: number; contentType: string } | null>;
}
```

DB stores **object key only** (`storage_assets.object_key`). The provider
is resolved per-tenant from `organizations.storage_provider` +
`organizations.storage_config` (encrypted JSON of endpoint/bucket, no
credentials — those come from server env keyed by provider name).

Adapters: R2, B2, S3, Spaces, MinIO, Supabase Storage (dev default).
Never hardcode a provider URL in code or DB.

## 7. Environments

Already established in `src/lib/env.ts` and `ENVIRONMENTS.md`. Three
isolated projects: `ryzion-dev`, `ryzion-staging`, `ryzion-prod`.
Zero shared secrets, DB, storage, or email.

## 8. Rollout order

1. **This turn** — planning docs (this file + SECURITY, TERMINOLOGY, DEPLOYMENT).
2. **Next migration** — organizations, organization_members, current_org(),
   is_org_member(), org_has_role(); add `organization_id` + `event_type` +
   `event_date` on every tenant table; backfill from existing owner_id.
3. **Code sweep** — rewrite RLS policies to org-scoped, update every
   `.functions.ts` to filter by `current_org()`, add org switcher to shell,
   rename UI copy Wedding → Event via the terminology map.
4. **Rename columns** — drop `wedding_date` in favor of `event_date`
   (keep as view alias for one release), same for `bride_name`/`groom_name`
   → `primary_client_name`/`secondary_client_name`.
5. **Auth hardening** — forgot/reset pages, email verify, rate limits.
6. **Storage abstraction**.
7. **Admin panel completeness** — org management, plans, feature flags.

Each step is a separate turn with its own migration + code changes.
