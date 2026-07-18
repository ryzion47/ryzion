# API Reference

Two surfaces:

- **Server functions** — typed RPC, called from React via `useServerFn(fn)`. Never a stable public URL.
- **Server routes** — HTTP endpoints under `/api/public/*`. Stable URLs for external callers.

All server functions defined in `src/lib/*.functions.ts`. All use Zod validation and `.middleware([requireSupabaseAuth])` unless noted.

## Server Functions (by domain)

### Onboarding — `src/lib/onboarding.functions.ts`
- `getOnboardingProfile()` → current profile
- `saveOnboardingStep(step, data)` → persists wizard step
- `completeOnboarding(payload)` → creates default org + memberships, sets `onboarded_at`

### CRM — `src/lib/crm.functions.ts`
- `listPipelines()` / `listStages(pipelineId)` / `listLeads(pipelineId?)`
- `createLead(input)` / `updateLead(id, input)` / `moveLead(id, stageId, position)` / `deleteLead(id)`
- `scoreLeadAI(id)` — AI enrichment via Lovable AI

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

### Settings — `src/lib/settings.functions.ts`
- `getOrganization()` / `updateOrganization(input)`
- `updateProfile(input)`

### AI — `src/lib/ai.functions.ts`
- `chat(messages, context?)` — Lovable AI Gateway (Gemini 3 Flash)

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
