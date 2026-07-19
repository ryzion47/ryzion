# Multi-tenancy

## Model

Three levels:

1. **Platform** — global (superadmin only).
2. **Organization** — the tenant. Owns all business data.
3. **User** — belongs to N organizations via `organization_members`. Has one active org via `profiles.current_organization_id`.

## Tenant Isolation

- Every business table has `organization_id UUID NOT NULL`.
- Every RLS policy filters on `organization_id = current_org() AND is_org_member(auth.uid(), organization_id)`.
- Cross-tenant reads are impossible at the DB layer, not just the app layer.

## Tenant Context

- Set by the user via the org switcher in the sidebar (`shell.tsx`).
- Persisted in `profiles.current_organization_id`.
- Read at query time by `current_org()` SECURITY DEFINER function.

## Tenant Middleware

- Client: `useOrganizations()` hook keeps the active org in memory + syncs to `profiles`.
- Server: `tg_set_organization_id` trigger auto-fills `organization_id` on INSERT if the app forgets. Prevents accidental rows without a tenant.

## Tenant Filtering

Every server fn either:

1. Runs under `requireSupabaseAuth` — RLS handles filtering, or
2. Explicitly passes `organizationId` and asserts membership before service-role writes.

## Storage Isolation

- All assets share a single bucket `ryzion-media`.
- Object keys are (planned) prefixed with `org/{organization_id}/{yyyy}/{mm}/{asset_id}`.
- `storage_assets` row-level policy also filters by org.
- Signed URLs are minted per-request with short TTL (≤15 min planned default).

## Database Isolation

Logical isolation only (shared Postgres). Physical isolation per tenant is out of scope; RLS provides the boundary.

## Security

- Bearer token proves identity → `auth.uid()`.
- `is_org_member(auth.uid(), organization_id)` proves membership.
- Combined in every SELECT/INSERT/UPDATE/DELETE policy.
- Superadmin bypasses via `supabaseAdmin` (service role) — used only in `admin-users.functions.ts` after an explicit `has_role` check.

## Diagram

```mermaid
flowchart LR
  U[User A] -->|"belongs to"| O1[Org 1]
  U -->|"belongs to"| O2[Org 2]
  U -->|"active"| O1
  V[User B] -->|"belongs to"| O1
  O1 --> L1[Leads / Projects / Invoices]
  O2 --> L2[Leads / Projects / Invoices]
  L1 -. RLS .-> RLS{{is_org_member?}}
```
