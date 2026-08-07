# Roadmap

## Completed

- Multi-tenant schema (organizations + memberships) with RLS across 22 tenant tables.
- 21 module surfaces live under `/app/*`.
- Onboarding wizard (3 steps: Company, Services, Review). Modules moved to Settings.
- Platform super-admin console + user management (invite/suspend/reset/soft-delete).
- Environment isolation (dev/staging/prod) with banner + Razorpay live-key guard.
- Operator design system (tokens, dark/light, density toggle).
- CRM Kanban with AI lead scoring (Gemini 3 Flash).
- Website Builder with 21 stackable sections (cream/gold aesthetic).
- Storage pipeline schema (tiers, derivative jobs, daily usage rollup).
- Env-aware seeding endpoint for super-admin bootstrap.

## In Progress

- Terminology sweep: Wedding → Event across UI copy.
- Object-key prefix `org/{org_id}/` on new uploads.
- Signed-URL TTL tightening to 15 min.
- Light mode polish across all 21 surfaces.

## Planned (next 4–8 weeks)

- Password HIBP + email verification (Supabase Auth config).
- `/forgot-password` public route + email flow.
- Rate limit table + guard on sensitive server fns.
- Custom transactional email (Resend / SES).
- Multi-provider storage adapter (B2, R2, Bunny).
- Derivative encoder worker (WebP/AVIF).
- Audit trail (`audit_events` + triggers).
- Global search across leads/projects/invoices.
- CRM empty-state Kanban columns (drop-first-lead affordance).
- Standardized `{ ok, code, message }` error shape on all server fns.

## Future

- Native mobile app (React Native).
- Offline-first mode for on-site event days.
- Realtime collaboration on invitations + galleries.
- White-label domains per organization.
- Plugin API for third-party integrations.

## Long-term Vision

Ryzion becomes the default operating system for every event business — global marketplace, embedded payments, cross-org referral network, AI-driven capacity planning.

## Enterprise Features

- SSO (SAML, OIDC).
- SCIM user provisioning.
- Per-org data residency (EU, IN, US).
- Signed audit export.
- SLA-backed uptime + support tier.
