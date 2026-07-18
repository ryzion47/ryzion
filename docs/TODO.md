# TODO

Scanned from codebase state at HEAD. Grouped by priority.

## High Priority (block production)

- [ ] Enable HIBP leaked-password check (Supabase Auth setting).
- [ ] Enforce email verification on protected routes.
- [ ] Add `/forgot-password` public route + Supabase recovery email flow.
- [ ] Add `rate_limits` table + guard on `reset-password`, `admin-users.createUser`, `admin-users.inviteUser`, `ai.chat`, `builder.generateSection`.
- [ ] Prefix all new storage object keys with `org/{organization_id}/`.
- [ ] Reduce default signed-URL TTL to 15 minutes.
- [ ] Standardize server-fn error shape `{ ok:false, code, message }` and remove raw Postgres error leaks.
- [ ] Deploy derivative encoder worker (thumb/webp/avif consumer of `storage_pipeline_jobs`).
- [ ] Persist chat history for `/app/ai` per org.

## Medium Priority

- [ ] Multi-provider storage adapter (B2 / R2 / Bunny / DO / MinIO).
- [ ] `audit_events` table + triggers on invoices, payments, `user_roles`, `organization_members`.
- [ ] CRM Kanban empty state — render stage columns with drop-first-lead affordance.
- [ ] Global search (leads + projects + invoices + assets).
- [ ] Recurring invoices + refunds + Razorpay webhook handler.
- [ ] Custom transactional email via Resend or SES.
- [ ] Pagination on `Gallery`, `Storage`, `CRM` list views.
- [ ] Wire `<picture>` WebP/AVIF fallbacks in Gallery.
- [ ] Complete Wedding→Event terminology sweep across all 21 module surfaces.
- [ ] Sign-out-of-all-devices button (`scope: 'global'`).

## Low Priority

- [ ] Migrate blanket light-mode CSS remap in `src/styles.css` to per-component token usage.
- [ ] Add `og:image` on marketing leaf routes.
- [ ] Marketing site: blog, careers, changelog pages.
- [ ] Calendar sync (Google, Apple).
- [ ] Attendance geofence.
- [ ] Vendor quote acceptance flow.
- [ ] Public magic-link auth for Client Portal.

## Future Improvements

- [ ] Native mobile app (React Native).
- [ ] Offline-first for event day.
- [ ] Realtime collab (Yjs / Liveblocks) on Builder + Gallery.
- [ ] SSO (SAML / OIDC).
- [ ] SCIM provisioning.
- [ ] Per-org data residency.
- [ ] Signed audit export.
