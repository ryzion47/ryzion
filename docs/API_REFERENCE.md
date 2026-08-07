# API Reference

Two surfaces:

- **Server functions** — typed RPC, called from React via `useServerFn(fn)`. Never a stable public URL.
- **Server routes** — HTTP endpoints under `/api/public/*`. Stable URLs for external callers.

All server functions defined in `src/lib/*.functions.ts`. All use Zod validation and `.middleware([requireSupabaseAuth])` unless noted.

`requireSupabaseAuth` also enforces the FREE-trial lock, so any function on it stops answering
once a trial expires. The five functions marked **(allow-expired)** below run on
`requireSupabaseAuthAllowExpired` instead — they are the only way a locked-out user can reach a
plan and pay for it. See [RBAC_AND_PERMISSIONS.md](RBAC_AND_PERMISSIONS.md).

## Server Functions (by domain)

### Onboarding — `src/lib/onboarding.functions.ts`

- `getOnboardingStatus()` **(allow-expired)** → profile, current platform role, the organization's
  plan and `trialEndsAt`. Allow-expired because the app shell calls it on every load; if it threw
  for a locked tenant the whole app would error instead of rendering the paywall.
- `completeOnboarding(payload)` → persists studio name, business type and service categories, sets
  `onboarded_at`, assigns the `admin` (owner) platform role, and seeds the default CRM pipeline +
  stages for the business type.

`company_type` is narrowed to `photography | planner | videography` — the only verticals with a
working workspace. The wizard renders the rest as "Coming soon" and disables them; the server
refuses them independently, because a disabled `<option>` is a client-side check.

### CRM — `src/lib/crm.functions.ts`

- `listPipelines()` / `listStages(pipelineId)` / `listLeads(pipelineId?)`
- `createLead(input)` / `updateLead(id, input)` / `moveLead(id, stageId, position)` / `deleteLead(id)`
- `scoreLeadAI(id)` — AI enrichment via AI

### Projects — `src/lib/projects.functions.ts`

- `listProjects()` / `getProject(id)` / `createProject(input)` / `updateProject(id, input)` / `deleteProject(id)`

### Tasks — `src/lib/tasks.functions.ts`

- `listTasks(scope?)` / `createTask` / `updateTask` / `completeTask` / `deleteTask`

### Calendar — `src/lib/calendar.functions.ts`

- `listEvents(range)` / `createEvent` / `updateEvent` / `deleteEvent`

### Team — `src/lib/team.functions.ts`

- `listMembers()` / `inviteMember(email, role)` / `updateMember` / `removeMember`
- `listAttendance(range)` / `punchIn` / `punchOut`

### Gallery — `src/lib/gallery.functions.ts`

- `listAlbums()` / `createAlbum` / `updateAlbum` / `deleteAlbum`
- `listAssets(albumId)`

### Storage — `src/lib/storage.functions.ts`

- `createUpload({ filename, mime, size })` → `{ assetId, signedUrl }`
- `markUploaded(assetId)` — enqueues derivative jobs
- `getSignedUrl(assetId, ttl?)` → GET url
- `deleteAsset(assetId)`
- `listAssets(filters)`
- `getUsage(range)` — daily rollup

### Builder — `src/lib/builder.functions.ts`

- `listSites()` / `getSite(id)` / `createSite` / `updateSite` / `publishSite(id)`
- `listVersions(siteId)` / `restoreVersion(versionId)`
- `generateSection(prompt, sectionType)` — AI copy generation

### Invites — `src/lib/invites.functions.ts`

- `listInvites()` / `createInvite` / `updateInvite` / `deleteInvite`

### Marketplace — `src/lib/marketplace.functions.ts`

- `listVendors(filters)` / `getVendor(id)`
- `requestQuote(vendorId, brief)` / `listMyQuotes()`

### Finance — `src/lib/finance.functions.ts`

- `listInvoices(filters)` / `createInvoice` / `updateInvoice` / `voidInvoice`
- `recordPayment(invoiceId, payload)` / `listPayments()`

### Analytics — `src/lib/analytics.functions.ts`

- `getKpis(range)` — pipeline value, revenue, storage, team utilization
- `getRevenueSeries(range)` / `getLeadFunnel(range)`

### Settings & Billing — `src/lib/settings.functions.ts`

- `getStudioSettings()` / `updateStudioSettings(input)` — studio profile, legal name, GSTIN
- `updatePreferences(input)` — per-user preference flags
- `getSubscriptionDetails()` **(allow-expired)** → `{ plan }` for the current organization
- `getTrialStatus()` **(allow-expired)** → `{ plan, trialEndsAt, isExpired, daysRemaining }`.
  What a locked workspace renders. It **reports** the lock; enforcement is in the middleware, so a
  client that ignores this response still gets nothing back from any workspace function.
- `createSubscriptionUpgradeOrder(plan, billing)` **(allow-expired)** → Razorpay order
- `updateSubscriptionPlan(...)` **(allow-expired)** → verifies the Razorpay signature, sets the
  paid plan and **clears `trial_ends_at`** so a stale timestamp cannot re-lock the workspace

### AI — `src/lib/ai.functions.ts`

- `chat(messages, context?)` — AI Gateway (OpenRouter)

### Admin Users — `src/lib/admin-users.functions.ts` (superadmin only)

- `listUsers(filters)`
- `createUser({ email, password?, role, sendInvite? })`
- `inviteUser({ email, role })`
- `suspendUser(userId)` / `restoreUser(userId)` / `softDeleteUser(userId)`
- `resetUserPassword(userId, newPassword)`
- `forceLogoutUser(userId)`
- `setUserRole(userId, role)`

## Server Routes

### `POST /api/public/seed-dev-admin`

Bootstraps the platform super-admin from env secrets. **Refuses in production.**

Request: none.
Response: `{ ok: true, created: boolean, email, userId } | { ok: false, reason }`.

### `POST /api/public/seed-demo`

Populates the current dev environment with demo studio + leads + projects. Idempotent.

## Error Shape

Server functions currently throw raw `Error` for unauthorized/invalid input. Standardized `{ ok:false, code, message }` shape is **planned**.

## Authentication

- Server functions: bearer token via `attachSupabaseAuth`. Missing = 401.
- Public routes: caller-specific (HMAC signature for webhooks, dev-env guard for seeders).

## Examples

```ts
// component
import { useServerFn } from "@tanstack/react-start";
import { listLeads } from "@/lib/crm.functions";

const fetchLeads = useServerFn(listLeads);
const { data } = useQuery({ queryKey: ["leads"], queryFn: () => fetchLeads({ data: {} }) });
```
