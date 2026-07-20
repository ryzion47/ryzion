# Ryzion Event OS - Bug Ledger

This document tracks identified bugs, their root causes, and verification processes during Production Stabilization Mode.

## BUG-0001: B2C Client Onboarding Crash and Missing Multi-Tenant Initialization

### Description

During B2C client onboarding (selecting the "Wedding Invitation" portal option), the application crashed due to an undefined reference to `invite.id` in `src/lib/auth.functions.ts` (the variable was only scoped within the `else` branch of code). Furthermore, it failed to initialize multi-tenant schema associations, default workspaces, settings, and legacy wedding invite rows.

### Root Cause

1. **Scope/Reference Error:** `return { ok: true, invitationAccountId: invite.id };` referenced `invite` which was declared locally in the `else` block (`const { data: invite, ... } = await ...`).
2. **Missing Workspace Setup:** B2C client onboarding bypassed the tenant/workspace creation entirely, leaving the client without an organization/workspace context.
3. **Vitest Runner Startup Crash:** Testing infrastructure failed to run because Vitest was scanning all third-party files in `node_modules_old` and playwright scripts, and lacked mocks for React Start AsyncLocalStorage request/server context.

### Resolution

1. **Fixed Reference Error:** Resolved the crash by using the shared `inviteId` string variable in `src/lib/auth.functions.ts`.
2. **Multi-Tenant Integration:** Added tenant, workspace membership, and legacy default invitation initialization in `onboardInvitation`:
   - Checks for existing workspace/tenant, and creates a new one under the `"FREE"` plan if missing.
   - Maps role `"client"` to both `organization_members` and `user_roles`.
   - Populates a default marigold template row in the legacy `wedding_invites` table if none exists.
3. **Unit & Integration Test Isolation:**
   - Appended scoped vitest options in `vite.config.ts` to scan only `src/tests/**/*.test.ts` and exclude `node_modules` and `node_modules_old`.
   - Configured global mocks for `@tanstack/react-start` (preserving other exports via `importOriginal` and mocking `createServerFn` to expose inner handler + invoke validation logic) and `@tanstack/react-start/server` in `src/tests/auth.test.ts`.
4. **Code Quality:** Added `node_modules_old` ignore patterns in `eslint.config.js` and `.prettierignore` to ensure rapid and clean verification loops.

### Verification

- **Unit Tests:** `npm run test` passes successfully.
- **Build Quality:** `npm run build` succeeds without bundle errors.
- **Linter & Format:** Formatting run successfully via `npm run format`.

## BUG-0002: Navigation and Sidebar Role Flicker During Client Login and Page Transitions

### Description

When a Client (Bride & Groom) logged in and navigated between modules, the application briefly flashed the Studio Owner sidebar, topbar, and/or dashboard before resolving and rendering the correct Client sidebar and layouts.

### Root Cause

1. **Asynchronous State Race Conditions:** The user type/profile and role were resolved asynchronously in two separate, duplicate locations (`useSessionUser` and `ModuleRegistryProvider`). Because both hooks initialized state as `null`, the sidebar layout defaulted to rendering the Studio Owner container and links before the Supabase database fetches resolved.
2. **Missing Redirection Block:** During transitions between `/app` (Studio) and `/invitations` (Client Portal) routes, the shells were allowed to mount and render their children before the redirection `navigate()` triggers ran.

### Resolution

1. **Single Source of Truth:** Consolidated all custom session, profile, and role query attributes into a single atomic fetch inside `useSessionUser()` (in `src/components/ryzion-app/shell.tsx`), selecting all required fields (`id, full_name, email, user_type, company_type, disabled_modules, studio`) and exposing a `loading` indicator.
2. **Zero-Query Registry:** Modified `ModuleRegistryProvider` to accept `user` as a prop, eliminating the duplicate query calls and reactively deriving `role` and synchronizing preferences directly from it.
3. **Rendering & Redirect Blocks:** Updated `Layout` in `shell.tsx` to compute an `isRedirecting` state. The layout blocks rendering and displays the `Loading workspace…` placeholder whenever `loading`, `!user`, or `isRedirecting` is true, preventing any flash of incorrect layouts or navigation items.
4. **Defensive Layout Skeletons:** Defined `SidebarSkeleton` using the existing pulse `Skeleton` components, rendering it inside the `Sidebar` if the user or role states are not yet defined.

### Verification

- **Unit Tests:** `npm run test` passes successfully.
- **Build & Linter:** Build compiles without errors (`npm run build`), formatting passes (`npm run format`), and the modified files are completely clean of new linter warnings.
- **Flicker Isolation:** Layout blocks all render paths until the role is resolved, guaranteeing that users are never exposed to another role's navigation components even for a single frame.

## BUG-0002A: Hook Order Violation and Application Error page on /invitations Route

### Description

After applying the sidebar flicker fix in BUG-0002, navigating to `/invitations` or doing a hard refresh sometimes caused the application to crash, displaying the generic error boundary page: "This page didn't load".

### Root Cause

1. **Conditional Hook Violations (Rules of Hooks):** In the `Sidebar` component in `src/components/ryzion-app/shell.tsx`, the newly introduced loading conditional early return statement:
   ```typescript
   if (loading || !user || !role) {
     return <SidebarSkeleton />;
   }
   ```
   was placed _above_ several React hook calls, including `useOrganizations()`, `useState()`, and `useMemo()` for `filteredGrouped` and `toggleable`.
2. **Symptom:** During initial load, the component returned early and executed 8 hooks. Once loaded, the component skipped the early return and executed those additional hooks (10 hooks total), violating the React invariant that hooks must be executed in the exact same order on every render. This threw `Error: Rendered more hooks than during the previous render.` which triggered the root error boundary.

### Resolution

1. **Reordered Hook Declarations:** Moved all React hook declarations (`useSessionUser`, `useNavigate`, `useModuleRegistry`, `useOrganizations`, `useState`, and `useMemo` hooks) to the very top of the `Sidebar` component, preceding the early return loading checks.
2. **Deterministic Render Paths:** Restored the deterministic lifecycle of React hooks while fully preserving the loading shell skeletons and flicker-free workspace redirect guards.

### Verification

- **Functional Validation:** Navigating to `/invitations` directly, hard refreshes, logging in/out, and going forward/backward in the browser history works seamlessly without error boundaries, blank pages, or flickering.
- **Unit Tests:** `npm run test` executes and passes cleanly.
- **Build Quality:** Production build (`npm run build`) compiles successfully without syntax or dependency bundle issues.

## BUG-0003: White Flash / Layout Remount During Route Navigation Between Invitation Modules

### Description

Navigating between the `/invitations` sub-modules (Dashboard, Templates, Builder, Gallery, Guests, RSVP, Publish, Billing, Profile) briefly rendered a completely blank white page/viewport before showing the loading skeleton/content.

### Root Cause

1. **Layout Nesting Inside Child Routes:** Every single invitation view route component (e.g. `InvitationDashboard`, `InvitationTemplates`, etc.) independently wrapped its page content in `<InvitationViewWrapper>` which rendered a local instance of the layout shell `<Layout>`.
2. **Layout Destruction and Re-creation:** When navigating between routes, the old route component was completely unmounted, destroying the layout shell, resetting the React state (including the session user query state `loading` back to `true`), and causing a full-page unmount/remount. This resulted in a brief white flash or viewport blanking as the layout re-instantiated and fetched database records.

### Resolution

1. **Persistent Parent Layout Route:** Moved the layout shell rendering into the parent layout route component `InvitationsLayout` in `src/routes/invitations.tsx` ([invitations.tsx](file:///Users/riyazjkazarani/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/routes/invitations.tsx)).
2. **Reactive Active Path & Breadcrumbs:** Updated the layout shell inside `InvitationsLayout` to dynamically read the URL path via `useLocation().pathname` and update the active menu item and breadcrumbs without layout unmounting.
3. **Simplified Child Wrapper:** Modified `InvitationViewWrapper` in `src/components/ryzion-app/invitation-views.tsx` ([invitation-views.tsx](file:///Users/riyazjkazarani/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/invitation-views.tsx)) to be a simple pass-through component rendering only `{children}`.
4. **Constrained Loading Skeleton:** The loading spinner skeleton is now rendered inside the layout shell's main content area, keeping the sidebar and topbar persistently mounted.

### Verification

- **Functional Validation:** Navigated through all invitation modules. The layout shell stays persistently mounted at all times, with only the inner content loading. Zero white flashes or full-viewport re-renders.
- **Unit Tests:** `npm run test` passes successfully.
- **Build & Linter:** Build succeeds (`npm run build`) and linter checks pass on the modified files.

## BUG-0004: Development Payment Simulator

### Description

In order to test the complete paid user experience for B2C client wedding websites (specifically the Website Publish Standard Plan for ₹499) in local development and staging environments, we required a simulation script to securely activate and reset account statuses without raw/uncontrolled direct SQL manipulation or bypassing service layer validation flows.

### Root Cause

Testing paid features (such as template designs and publishing websites) required executing real Razorpay checkouts, which is impossible in sandboxed offline testing environments. Direct SQL table updates bypassed code paths, risking transaction or invoice/audit gaps.

### Resolution

1. **Created Development Payment Simulator:** Wrote a command-line script in `src/scripts/dev-activate-plan.js` ([dev-activate-plan.js](file:///Users/riyazjkazarani/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/scripts/dev-activate-plan.js)) and exposed the execution mapping `"dev:activate-plan": "node src/scripts/dev-activate-plan.js"` inside `package.json`.
2. **Deterministic Transaction Simulation:** Emulates the Razorpay verify and activation flows by inserting a paid order row in the `invitation_orders` table (with simulated Razorpay identifiers and amounts) and setting the client user's `invitation_accounts.payment_status` to `"paid"` under the Standard (`"STANDARD"`) plan.
3. **Reset and Reversion Support:** Implemented `--reset` / `--deactivate` options in the simulator script to clean/delete simulation logs and restore the client account status to draft/pending for repeat checkout journey test runs.
4. **Interactive Billing Interface:** Created the `getInvitationOrders` server function in `src/lib/invitation.functions.ts` and refactored the `InvitationBilling` view in `src/components/ryzion-app/invitation-views.tsx` to query and print all transaction listings dynamically in a modern table instead of returning a hardcoded "no history" state.

### Verification

- **Activation Command:** Verified running `npm run dev:activate-plan -- --email couple@demo.com --plan publish` completes successfully and updates the database records.
- **Paid Experience Verification:** Checked Dashboard paid badges, publish website operations, and billing history tables in the browser. All features work seamlessly, showing the ₹499 paid status and transaction listing.
- **Unit & Build Checks:** `npm run test` executes successfully, and `npm run build` compiles cleanly.

---

## BUG-0005: Website Identity & Human-Friendly Public URLs

### Description

Enable B2C clients to fully customize their wedding website (template switching, content editing, URL configuration) before making any payment. Payment is required only to publish the website publicly. Public wedding URLs are served at root-level human-friendly paths (e.g., `ryzion.app/asha-rohan`) instead of UUID-based paths.

### Changes

1. **Database Migration:** Added `public_slug` (unique, indexed), `website_name`, `slug_reserved_at`, and `slug_status` columns to `invitation_accounts`. Created a `slugify()` PG function and a backfill script for existing records. Migration file: `supabase/migrations/20260719183000_human_friendly_urls.sql`.
2. **Slug Validation & Availability:** Implemented `cleanSlug()`, `validateSlug()`, `checkSlugAvailability`, and `updateInvitationSlug` server functions in `src/lib/invitation.functions.ts`. Enforces `a-z0-9-` characters, 3-50 length, and reserved word filtering. Returns automated slug suggestions when a slug is taken.
3. **Builder Identity Panel:** Added a persistent "Website Identity" section to the Website Builder (`InvitationBuilder`) with live URL validation, availability indicators, and clickable alternative slug suggestions.
4. **Enhanced Watermark:** Updated the Builder preview watermark to show "DRAFT PREVIEW — Purchase ₹499 to Publish" for unpaid accounts (previously only checked publish status).
5. **Public Route:** Created `src/routes/$public_slug.tsx` for root-level public wedding pages with full SEO meta tags (OG, Twitter, robots). Unpublished pages show a "Coming Soon" screen. Published pages render a full-page wedding template.
6. **Human-Friendly URLs:** Dashboard and Publish views updated to show `ryzion.app/{public_slug}` instead of `ryzion.app/i/{uuid}`.
7. **Dev Script Updated:** `dev-activate-plan.js` now populates `public_slug` and `website_name` during account creation and plan activation.
8. **Documentation:** Created `docs/URL_ROUTING.md`, `docs/PUBLISH_FLOW.md`, `docs/WEBSITE_BUILDER.md`, and `docs/SEO.md`.

### Files Modified

- `src/lib/invitation.functions.ts` — New server functions for slug management
- `src/components/ryzion-app/invitation-views.tsx` — Builder identity panel, watermark, URL references
- `src/scripts/dev-activate-plan.js` — public_slug backfill support
- `supabase/all_migrations.sql` — Appended new DDL
- `docs/BUG_LEDGER.md` — This entry

### Files Created

- `supabase/migrations/20260719183000_human_friendly_urls.sql`
- `src/routes/$public_slug.tsx`
- `src/scripts/run-migration.js`
- `docs/URL_ROUTING.md`
- `docs/PUBLISH_FLOW.md`
- `docs/WEBSITE_BUILDER.md`
- `docs/SEO.md`

---

## BUG-0006: Professional Template Marketplace & Builder Preview Mode

### Description

Transform the current template page into a premium template marketplace and create an interactive preview mode directly inside the Website Builder, eliminating separate modals. Allow users to scroll and preview standard/premium designs across Mobile, Tablet, and Desktop viewports before applying themes. Integrate the template engine with the public route.

### Changes

1. **Route Search Validation**: Modified `src/routes/invitations.builder.tsx` to validate search query parameter `previewTemplate` using Zod.
2. **Database Migration Updated**: Updated the migration `supabase/migrations/20260719183000_human_friendly_urls.sql` and `supabase/all_migrations.sql` to add `template_id` (defaulting to `'classic'`), `story`, and `venue_address` columns to the `invitation_accounts` table.
3. **Template Selection Server Action**: Created `selectInvitationTemplate` in `src/lib/invitation.functions.ts` to persist active layout configurations defensively.
4. **Unified Template Engine**: Designed `WeddingRenderer` in `src/components/ryzion-app/invitation-views.tsx` separating design templates from content. Built layout definitions for Classic Minimalist, Royal Gold, and Blossom Pink watercolor themes.
5. **Template Marketplace view**: Redesigned `InvitationTemplates` view. Replaced immediate selections with catalog cards containing descriptions, category labels, premium tiers, interactive previews, and apply buttons.
6. **Builder Preview and Edit Modes**: Reconstructed `InvitationBuilder` view. In Preview Mode, renders a viewport switcher (Mobile/Tablet/Desktop), scrollable rendering engine canvas, and apply button. In Edit Mode, shows input forms alongside phone preview, supporting debounced autosaves to the database.
7. **Public Route Integration**: Modified `src/routes/$public_slug.tsx` to import and utilize the unified `WeddingRenderer` for rendering published wedding invitations.
8. **Unit Tests**: Added test cases for the template selection handler inside `src/tests/invitation.test.ts`. All 15 tests passed.
9. **Documentation**: Created `docs/TEMPLATE_MARKETPLACE.md`, `docs/TEMPLATE_ENGINE.md`, `docs/BUILDER.md`, and `docs/LIVE_PREVIEW.md`.

### Files Modified

- `src/routes/invitations.builder.tsx`
- `src/lib/invitation.functions.ts`
- `src/components/ryzion-app/invitation-views.tsx`
- `src/routes/$public_slug.tsx`
- `src/tests/invitation.test.ts`
- `supabase/migrations/20260719183000_human_friendly_urls.sql`
- `supabase/all_migrations.sql`
- `docs/BUG_LEDGER.md`

### Files Created

- `docs/TEMPLATE_MARKETPLACE.md`
- `docs/TEMPLATE_ENGINE.md`
- `docs/BUILDER.md`
- `docs/LIVE_PREVIEW.md`

---

## BUG-0007: Platform Administration Console

### Description

Replaced legacy Super Admin dashboard with the permanent Platform Administration system used to operate the production SaaS. All administrative actions (subscription changes, manual purchase grants with offline payment methods, plan extensions, customer account management, impersonation, and per-user module visibility overrides) execute through production services, enforcing audit logs, history records, user notifications, and permission refreshes.

### Changes

1. **Database Schema Migration**: Created `supabase/migrations/20260720210000_platform_administration.sql` and updated `supabase/all_migrations.sql` with DDL for `purchases`, `billing_ledgers`, `subscription_history`, `impersonation_logs`, `notifications`, `user_module_permissions`, and superadmin RLS policies.
2. **Production Server Functions**: Created `src/lib/platform-admin.functions.ts` providing type-safe TanStack Start server functions (`adminGetDashboardStats`, `adminListCustomers`, `adminGetCustomerDetails`, `adminCustomerAction`, `adminSubscriptionAction`, `adminGrantPurchase`, `adminStartImpersonation`, `adminExitImpersonation`, `adminUpdateUserModules`).
3. **Environment & Impersonation Banners**: Updated `src/components/ryzion-app/shell.tsx` to display top environment banners (Development = Red, Testing = Orange, Production = None) and Impersonation Yellow Banner (`Currently Impersonating user@email.com` + `Exit Impersonation` button).
4. **Per-User Module Visibility**: Updated `src/components/ryzion-app/shell.tsx` and `src/components/ryzion-app/modules.tsx` to filter navigation items based on `user.disabled_modules`. Unchecked modules never render.
5. **Platform Administration Console UI**: Reconstructed `src/components/ryzion-app/admin.tsx` and `src/routes/app.admin.tsx` with 8 primary tabs (Dashboard, Customers, Commerce, Platform, Operations, Security, Reports, Settings), Customer Details modal with 11 sub-tabs, offline payment manual grant modal, and impersonation workflows.
6. **Unit Tests**: Created `src/tests/platform-admin.test.ts` testing customer actions, subscription changes, offline payment purchase grants, plan extensions, impersonation sessions, and module visibility. All 23 tests pass cleanly.
7. **Documentation**: Created 11 documentation files in `docs/` (`PLATFORM_ADMINISTRATION.md`, `CUSTOMERS.md`, `COMMERCE.md`, `PLATFORM.md`, `OPERATIONS.md`, `SECURITY.md`, `REPORTS.md`, `SETTINGS.md`, `IMPERSONATION.md`, `MODULE_VISIBILITY.md`, `OFFLINE_PAYMENTS.md`).

### Files Modified

- `src/routes/app.admin.tsx`
- `src/components/ryzion-app/admin.tsx`
- `src/components/ryzion-app/shell.tsx`
- `src/components/ryzion-app/modules.tsx`
- `supabase/all_migrations.sql`
- `docs/BUG_LEDGER.md`

### Files Created

- `supabase/migrations/20260720210000_platform_administration.sql`
- `src/lib/platform-admin.functions.ts`
- `src/tests/platform-admin.test.ts`
- `docs/PLATFORM_ADMINISTRATION.md`
- `docs/CUSTOMERS.md`
- `docs/COMMERCE.md`
- `docs/PLATFORM.md`
- `docs/OPERATIONS.md`
- `docs/SECURITY.md`
- `docs/REPORTS.md`
- `docs/SETTINGS.md`
- `docs/IMPERSONATION.md`
- `docs/MODULE_VISIBILITY.md`
- `docs/OFFLINE_PAYMENTS.md`

---

## BUG-0008: Dynamic Module Access Engine

### Description

Implemented a complete dynamic Module Access Engine eliminating hardcoded sidebar navigation. Permissions resolve dynamically across a 6-level hierarchy (Platform Default → Subscription Plan → Studio Override → Role Override → User Override → Manual Module Visibility Override). Manual overrides always win as highest priority. Access enforcement operates on both frontend (dynamic navigation) and backend (server functions/API routes throw 403 Forbidden). Changes trigger audit logs, user notifications, and event-driven sidebar updates without page refreshes.

### Changes

1. **Database Schema Migration**: Created `supabase/migrations/20260720220000_module_access_engine.sql` and updated `supabase/all_migrations.sql` with tables `plan_module_defaults`, `studio_module_overrides`, `role_module_overrides`, `user_module_overrides`, `manual_module_overrides`, `module_audit_events`, and superadmin RLS policies.
2. **Core Server Resolver**: Created `src/lib/module-access.server.ts` implementing `resolveUserModuleAccess`, `assertModuleAccess` security guard, `setManualModuleOverride`, and `setPlanModuleDefault`.
3. **Frontend Event-Driven Navigation**: Updated `src/components/ryzion-app/modules.tsx` and `src/components/ryzion-app/shell.tsx` with `ryzion:modules_updated` event listener and route security guards that block direct navigation to restricted modules.
4. **Platform Administration UI**: Updated `src/components/ryzion-app/admin.tsx` with 6-level hierarchy diagram, plan defaults matrix, and customer module overrides checkbox list displaying resolution badges and live event dispatching.
5. **Unit Tests**: Created `src/tests/module-access.test.ts` verifying permission cascading, manual override precedence, server-side 403 access denial, audit logging, and notifications. All 27 unit tests pass cleanly.
6. **Documentation**: Updated `docs/MODULE_VISIBILITY.md` and `docs/BUG_LEDGER.md`.

### Files Modified

- `src/components/ryzion-app/admin.tsx`
- `src/components/ryzion-app/shell.tsx`
- `src/components/ryzion-app/modules.tsx`
- `supabase/all_migrations.sql`
- `docs/MODULE_VISIBILITY.md`
- `docs/BUG_LEDGER.md`

### Files Created

- `supabase/migrations/20260720220000_module_access_engine.sql`
- `src/lib/module-access.server.ts`
- `src/tests/module-access.test.ts`

---

## BUG-0009: Dynamic Builder Data Integrity & Template Engine Overwriting User Data

### Description

Switching website templates replaced the logged-in user's authentic invitation data (Bride Name, Groom Name, Dates, Venue, Story) with hardcoded template demo content (e.g. `Asha & Rohan`, `The Leela Palace`). Hardcoded demo names also persisted in template instantiations and default section catalogs.

### Root Cause

1. **Destructive Template Switcher**: `handleUseTemplate` in `invitation-views.tsx` and `useTemplate` in `use-builder.tsx` called `instantiateTemplate(tpl)`, which generated a brand new document from hardcoded section defaults and executed `updateBuilderDocument` / `replace-doc`, completely overwriting the user's existing section data (`nameA`, `nameB`, `dateLabel`, `venueLine`, `people`, `stories`, `events`, etc.).
2. **Hardcoded Demo Content**: `DEFAULT_CONTENT` in `builder-types.ts` and `SECTION_CATALOG` in `builder-sections.tsx` contained static demo strings (`Asha`, `Rohan`, `The Leela Palace`, `Bengaluru`, `20 August 2026`) instead of generic placeholders.

### Resolution

1. **Non-Destructive Template Engine**: Created `applyTemplateToDocument(currentDoc, tpl, accContext)` in `src/lib/builder-types.ts`. Switching templates updates the theme (colors, typography, button style, visual effects) and section structure without wiping out user section content (`nameA`, `nameB`, `dateLabel`, `venueLine`, `people`, `stories`, `events`).
2. **Placeholder System**: Replaced static demo strings in `DEFAULT_CONTENT` and `SECTION_CATALOG` with generic placeholders (`Bride`, `Groom`, `Select Wedding Date`, `Enter Venue`, `Tell your story...`, `#YourWedding`).
3. **Data Source Resolution Hierarchy**: Implemented resolution priority: `Draft Document` → `Invitation Database` → `Authenticated User` → `Generated Placeholder` → `Null`.
4. **Bi-Directional Synchronization**: Edits in the Website Builder inspector (Name A, Name B, Venue Line) auto-sync back to `invitation_accounts` (`bride_name`, `groom_name`, `venue_address`), keeping preview mode, canvas, inspector, database, and published websites synchronized.
5. **Unit Tests**: Added template engine data integrity tests in `src/tests/invitation.test.ts` verifying that switching templates preserves custom user content (`Priya & Rahul`).

### Files Modified

- `src/lib/builder-types.ts`
- `src/lib/invitation.functions.ts`
- `src/components/ryzion-app/invitation-views.tsx`
- `src/components/ryzion-app/builder/use-builder.tsx`
- `src/components/ryzion-app/builder-sections.tsx`
- `src/tests/invitation.test.ts`
- `docs/BUG_LEDGER.md`

---

## BUG-0010: Production Workflow Integration Audit

### Description

Verified that every Platform Administration action (Subscription Changes, Manual Purchase Grants, Manual Module Visibility Overrides, Account Quick Actions, Impersonation) traces cleanly from UI → Server Action → Database → Audit Log → Notifications → Permission Refresh → Realtime Event → Customer UI (Dashboard, Builder, Billing, Sidebar, Module Access, Public Website).

### Root Cause & Audit Findings

1. **Storage Metrics Allocation Fallback**: `adminGetCustomerDetails` hardcoded `storage.usedGb` to `2.4` when profile data was absent, rather than reading dynamic `storage_used_mb` / `storage_limit_mb` from `invitation_accounts`.
2. **Missing Customer Details Sub-Tabs Renderers**: 8 out of 11 Customer Details drawer sub-tabs (`subscriptions`, `purchases`, `invitations`, `billing`, `storage`, `sessions`, `permissions`, `audit`) were defined in the tab list but lacked component rendering blocks.
3. **Cross-Table Sync Gaps**: `adminManageSubscription` updated `subscriptions` but did not update `invitation_accounts.selected_plan`. `adminGrantPurchase` inserted `purchases` and `billing_ledgers` but did not update `invitation_accounts.payment_status` / `status` / `storage_limit_mb`.
4. **Realtime Cross-Tab Event Listeners**: Changing subscriptions or granting purchases in Platform Admin did not trigger custom events (`ryzion:subscription_updated`, `ryzion:modules_updated`) to instantly refresh client navigation, sidebar, builder, and billing without page reloads.

### Resolution

1. **Dynamic Storage Resolution**: Refactored `adminGetCustomerDetails` in `src/lib/platform-admin.functions.ts` to calculate `allocatedGb` and `usedGb` dynamically from `invitation_accounts` (`storage_limit_mb`, `storage_used_mb`).
2. **Complete 11-Tab Customer Details UI**: Added complete production data UI blocks for all 11 sub-tabs (`profile`, `subscriptions`, `purchases`, `invitations`, `billing`, `storage`, `sessions`, `permissions`, `modules`, `audit`, `actions`) in `src/components/ryzion-app/admin.tsx`.
3. **Database Cross-Table Synchronization**:
   - `adminManageSubscription` auto-syncs `invitation_accounts.selected_plan = newPlan`.
   - `adminGrantPurchase` auto-syncs `invitation_accounts.payment_status = "paid"` and `status = "published"` for website grants, and increments `storage_limit_mb` for storage top-ups.
4. **Realtime Custom Events & Listeners**: Added `ryzion:subscription_updated` and `ryzion:modules_updated` event dispatches and hook listeners in `admin.tsx` and `shell.tsx` (`useSessionUser`). UI updates instantly in real-time across Dashboard, Builder, Sidebar, Module Access, and Billing.
5. **Centralized Placeholder System**: Created `src/lib/placeholders.ts` exporting `PLACEHOLDERS` dictionary and `resolvePlaceholder()` helper for zero-mock, zero-placeholder single source of truth across website builder.

### Files Modified

- `src/lib/placeholders.ts` *(NEW Centralized Placeholder System)*
- `src/lib/platform-admin.functions.ts`
- `src/components/ryzion-app/admin.tsx`
- `src/components/ryzion-app/shell.tsx`
- `src/tests/platform-admin.test.ts`
- `docs/BUG_LEDGER.md`

---

## BUG-0011: Template Marketplace, Event Type Architecture & Builder Integration

### Description

Fixed Template Marketplace active state visual indicators and preview routing disconnections, and established Event Type as a first-class entity governing builder configurations, section compatibility, dynamic form field labels, and event-aware placeholders across 12 supported event categories.

### Root Cause

1. **Unidentified Active Template**: The Template Marketplace rendered identical "Use This Template" buttons across active and inactive cards, without visual badges or disabled states on the currently applied template.
2. **Preview Routing Disconnect**: Clicking "Preview in Builder" passed `previewTemplate` URL search parameter, but `use-builder.tsx` ignored the query parameter, causing the builder to display the user's saved draft theme instead of rendering a non-mutating preview of the selected template.
3. **Implicit Wedding Assumption**: Builder section catalogs, inspector input labels (`nameA` -> "Name A"), and placeholder engines assumed every account was a Wedding, providing no dynamic adaptation for Birthdays, Corporate Events, Nikah, Engagement, Baby Shower, Naming Ceremonies, or Housewarming.

### Resolution

1. **Event Type Architecture (`src/lib/event-types.ts`)**: Established 12 first-class event types (`WEDDING`, `BIRTHDAY`, `ENGAGEMENT`, `NIKAH`, `CORPORATE`, `HOUSEWARMING`, `BABY_SHOWER`, `NAMING_CEREMONY`, `ANNIVERSARY`, `GRADUATION`, `FESTIVAL`, `CUSTOM`). Each owns an `EventTypeConfig` defining section lists, field labels, placeholders, and person visibility.
2. **Current Template Active State**: Marketplace now renders a prominent `"✓ CURRENT TEMPLATE"` badge, emerald border highlight, and disables the action button on the currently saved template.
3. **Non-Mutating Preview Mode**: `use-builder.tsx` inspects `previewTemplate` search parameter, applies template preview styling in memory without mutating saved draft, blocks autosave, and renders an amber top banner (`"PREVIEW MODE — Showing template preview..."`) with options to confirm or cancel.
4. **Event-Aware Placeholders & Forms**: `placeholders.ts` exports `getEventPlaceholders(eventType)`. Inspector (`right-sidebar.tsx`) resolves dynamic labels (e.g. "Birthday Person", "Company / Event Title", "Nikah Date & Time", "Party Venue"). Add Section catalog (`left-sidebar.tsx`) filters sections compatible with the active event type.
5. **Unit Test Suite (`src/tests/event-types.test.ts`)**: Added unit tests covering all 12 event types, event placeholder resolution, event-aware draft document factories, and template switching data integrity.

### Files Modified

- `src/lib/event-types.ts` *(NEW Event Type Architecture Engine)*
- `src/lib/placeholders.ts` *(Event-aware placeholder provider)*
- `src/lib/builder-types.ts` *(Re-exported event-types & event-aware createDocumentForAccount)*
- `src/lib/invitation.functions.ts` *(event_type DB field support & fallback)*
- `src/components/ryzion-app/invitation-views.tsx` *(Current Template badge & Marketplace controls)*
- `src/components/ryzion-app/builder/use-builder.tsx` *(Non-mutating preview template loader & autosave guard)*
- `src/components/ryzion-app/builder/topbar.tsx` *(Preview mode top banner & confirmation buttons)*
- `src/components/ryzion-app/builder/right-sidebar.tsx` *(Event-aware inspector field labelizer)*
- `src/components/ryzion-app/builder/left-sidebar.tsx` *(Event-aware section catalog filtering)*
- `src/tests/event-types.test.ts` *(New unit test suite)*
- `docs/BUG_LEDGER.md`






