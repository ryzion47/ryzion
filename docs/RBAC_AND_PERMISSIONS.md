# RBAC & Permissions

Two independent role dimensions:

1. **Platform roles** in `user_roles` — used for cross-tenant abilities (superadmin console, billing overrides).
2. **Organization roles** in `organization_members.role` — used for per-tenant abilities.

## Platform Roles

| Role         | Ability                                                             |
| ------------ | ------------------------------------------------------------------- |
| `superadmin` | Full access to `/app/admin`, all orgs, seed/reset, user management. |
| `owner`      | Reserved.                                                           |
| `admin`      | Reserved.                                                           |
| `manager`    | Reserved.                                                           |
| `member`     | Default authenticated user.                                         |
| `viewer`     | Read-only stub.                                                     |

Checked via `public.has_role(auth.uid(), 'superadmin')`.

## Organization Roles (`org_role_enum`)

| Role      | Ability                                                            |
| --------- | ------------------------------------------------------------------ |
| `owner`   | Full org control: billing, delete org, invite anyone, change plan. |
| `admin`   | Everything except billing + delete org.                            |
| `manager` | Manage projects, CRM, team, gallery, finance write.                |
| `member`  | Read + write own scope (assigned leads/projects/tasks).            |
| `viewer`  | Read-only.                                                         |

Checked via `public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::org_role_enum[])`.

## Permission Matrix

| Surface                         | viewer | member | manager | admin | owner | superadmin |
| ------------------------------- | ------ | ------ | ------- | ----- | ----- | ---------- |
| Dashboard read                  | ✅     | ✅     | ✅      | ✅    | ✅    | ✅         |
| CRM read                        | ✅     | ✅     | ✅      | ✅    | ✅    | ✅         |
| CRM write                       | ❌     | ✅     | ✅      | ✅    | ✅    | ✅         |
| Delete lead                     | ❌     | ❌     | ✅      | ✅    | ✅    | ✅         |
| Finance read                    | ❌     | own    | ✅      | ✅    | ✅    | ✅         |
| Finance write (invoice/payment) | ❌     | ❌     | ✅      | ✅    | ✅    | ✅         |
| Team management                 | ❌     | ❌     | ✅      | ✅    | ✅    | ✅         |
| Settings (org)                  | ❌     | ❌     | ❌      | ✅    | ✅    | ✅         |
| Billing / delete org            | ❌     | ❌     | ❌      | ❌    | ✅    | ✅         |
| Platform admin (`/app/admin`)   | ❌     | ❌     | ❌      | ❌    | ❌    | ✅         |

## Role Hierarchy

```
superadmin  (platform)
   │
   ▼ can impersonate/manage
owner > admin > manager > member > viewer   (per-org)
```

Hierarchy is not currently automated — each policy names roles explicitly.

## Frontend Guards

- `/app/admin` — role probe on mount, redirects non-superadmin to `/app`.
- Module-level guards (e.g. delete buttons) are **partially implemented**; most surfaces rely on RLS returning empty rowsets or DB error rather than pre-hiding UI.

## Backend Guards

- `requireSupabaseAuth` middleware attaches a user-scoped Supabase client (every query then
  respects RLS) **and enforces the FREE-trial lock** via `assertSubscriptionActive()`.
- `requireSupabaseAuthAllowExpired` is the same middleware without the trial lock. Use it only for
  routes a locked-out user needs in order to stop being locked out (view the plan, pay, record the
  payment, render the shell). Gating is default-deny: a new server function is locked unless
  someone deliberately moves it to this middleware, and `src/tests/subscription.wiring.test.ts`
  fails if the allowlist grows. See [PRICING.md](PRICING.md) for the full contract.
- Admin-only server functions (`admin-users.functions.ts`) call `has_role(auth.uid(), 'superadmin')` explicitly before importing `supabaseAdmin`.

## Role Assignment at Onboarding

The first user of a workspace is always its owner. `completeOnboarding` assigns the platform role
`admin` by default — onboarding no longer asks the user to pick a role, and staff arrive later by
invitation.

This write uses the **service-role client**. `public.user_roles` has SELECT policies and no INSERT
policy, so writing it through the user's own client is refused by RLS. That write previously went
unchecked, so onboarding reported success and left the owner with no role at all. Escalation stays
impossible by type: the assignable set does not contain `superadmin`, so a privilege escalation is
a compile error rather than a runtime check.

## Permission Flow

```mermaid
flowchart TD
  A[User calls server fn] --> B[attachSupabaseAuth adds bearer]
  B --> C[requireSupabaseAuth verifies JWT]
  C --> D[context.supabase = RLS-user client]
  D --> E[SQL runs under auth.uid()]
  E --> F[RLS policy: is_org_member + org_has_role]
  F --> G{allowed?}
  G -- yes --> H[return rows]
  G -- no --> I[empty result / policy denial]
```
