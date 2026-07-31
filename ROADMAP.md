# Ryzion — Platform Implementation Roadmap
**Role:** Chief Software Architect  
**Project:** Event Business Operating System  
**Timeline Scope:** Multi-Phase Transition Blueprint

This document defines the chronological implementation roadmap for Ryzion. It organizes the refactoring from a single-niche wedding builder into a multi-tenant Event Business OS, broken into 11 milestones.

---

## Roadmap Overview

```mermaid
gantt
    title Ryzion Platform Implementation Timeline
    dateFormat  YYYY-MM-DD
    section Core Infrastructure
    M1: Platform Foundation   :active, des1, 2026-07-25, 14d
    M2: Authentication        : des2, after des1, 10d
    M3: Billing               : des3, after des2, 14d
    section Studio Operations
    M4: Studio CRM            : des4, after des3, 10d
    M5: Client Portal         : des5, after des4, 12d
    M6: Invitations           : des6, after des5, 14d
    M7: Gallery               : des7, after des6, 12d
    section Advanced Services
    M8: AI Integrations       : des8, after des7, 10d
    M9: Mobile Optimization   : des9, after des8, 8d
    M10: Analytics & Audit    : des10, after des9, 10d
    M11: Production Release   : des11, after des10, 7d
```

---

## Milestone 1: Platform Foundation
### Goals
*   Establish dynamic tenant boundaries via multi-tenancy database structures and row-level security (RLS).
*   Integrate the dynamic Business Type Engine to dynamically override terminology and label sets across all workspace categories.
*   Resolve the critical RLS impersonation engine visibility bug.

### Dependencies
*   Supabase PostgreSQL migrations engine.

### Files Affected
*   [org.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/org.ts)
*   [business-engine.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/business-engine.ts)
*   [shell.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/shell.tsx)
*   [admin.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/admin.tsx)
*   [20260718081955_c140cf63-261a-45a0-8935-bd26fa8deeaf.sql](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/supabase/migrations/20260718081955_c140cf63-261a-45a0-8935-bd26fa8deeaf.sql)

### Estimated Complexity
*   **Complexity:** Medium (Complex RLS updates)
*   **Duration:** 14 Days

### Risks
*   **Data Leakage:** Minor errors in RLS code could allow users to view other tenants' workspaces.
*   **Recursion Crashes:** Writing RLS queries that read other RLS-controlled tables can crash database requests.

### Testing Strategy
*   **Automated Tests:** Execute SQL tests matching various role combinations to ensure tenants cannot read external rows.
*   **Manual Verification:** Log in as two separate workspace owners and verify that lists filter correctly.

### Rollback Strategy
*   Revert the migration and restore policies to use the previous user-scoped configurations.

---

## Milestone 2: Authentication & Sessions
### Goals
*   Secure authentication by implementing Password HIBP (Have I Been Pwned) checks and enforcing email confirmation.
*   Implement dedicated `/forgot-password` and `/reset-password` recovery routes.
*   Enable active session checks to validate token revocations in real-time.

### Dependencies
*   Milestone 1 (Platform Foundation)

### Files Affected
*   [auth.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/auth.functions.ts)
*   [auth-middleware.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/integrations/supabase/auth-middleware.ts)
*   [forgot-password.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/routes/forgot-password.tsx)
*   [reset-password.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/routes/reset-password.tsx)

### Estimated Complexity
*   **Complexity:** Low
*   **Duration:** 10 Days

### Risks
*   **User Lockouts:** Broken token parsing or recovery links can prevent active users from signing in.

### Testing Strategy
*   **Automated Tests:** Run mock tests requesting password resets and verify the limits on requests.
*   **Manual Verification:** Trigger the forgot-password flow and test email verification links.

### Rollback Strategy
*   Disable HIBP checks in Supabase parameters and redirect password resets to standard login forms.

---

## Milestone 3: Billing & Pricing CMS
### Goals
*   Migrate hardcoded subscription boundaries into database-driven `plans` controls.
*   Integrate `PricingPage.tsx` with the dynamically loaded `pricing_cms` table.
*   Connect the Razorpay order pipeline and HMAC signature verification webhooks.

### Dependencies
*   Milestone 1 (Platform Foundation)

### Files Affected
*   [pricing.config.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/pricing.config.ts)
*   [promotion.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/promotion.ts)
*   [PricingPage.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion/PricingPage.tsx)
*   [webhooks.razorpay.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/routes/api/public/webhooks.razorpay.ts)

### Estimated Complexity
*   **Complexity:** High (Real financial webhooks)
*   **Duration:** 14 Days

### Risks
*   **Reconciliation Drift:** Webhook failures could result in processed payments not updating active subscriptions.

### Testing Strategy
*   **Automated Tests:** Mock Razorpay webhook payloads and verify signatures using test keys.
*   **Manual Verification:** Run test transactions on the staging platform to check subscription transitions.

### Rollback Strategy
*   Set a static fallback to bypass payment updates, keeping the active subscription status unchanged until reconciliation.

---

## Milestone 4: Studio CRM
### Goals
*   Deliver the core drag-and-drop Kanban Board CRM with customizable stage configurations.
*   Implement pipeline allocations dynamically mapped to chosen business categories.
*   Prevent raw database error strings from leaking to the CRM client.

### Dependencies
*   Milestone 1 (Platform Foundation)

### Files Affected
*   [crm.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/crm.functions.ts)
*   [crm.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/crm.tsx)
*   [app.crm.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/routes/app.crm.tsx)

### Estimated Complexity
*   **Complexity:** Medium
*   **Duration:** 10 Days

### Risks
*   **Data Drift:** UI issues during kanban drag-and-drop could result in items saving in the wrong position or phase.

### Testing Strategy
*   **Automated Tests:** Verify lead mutations and database transactions.
*   **Manual Verification:** Drag leads between Kanban stages and verify that lists update correctly.

### Rollback Strategy
*   Disable Kanban sorting triggers and return to static list views.

---

## Milestone 5: Client Portal
### Goals
*   Implement the secure client portal allowing couples or corporate clients to log in.
*   Support moodboard views, contract signatures, and file selection.
*   Enforce RLS scopes restricted strictly to `client_user_id`.

### Dependencies
*   Milestone 2 (Authentication)

### Files Affected
*   [client-portal.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/client-portal.tsx)
*   [app.client-portal.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/routes/app.client-portal.tsx)
*   [20260724210000_client_workflow.sql](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/supabase/migrations/20260724210000_client_workflow.sql)

### Estimated Complexity
*   **Complexity:** Medium
*   **Duration:** 12 Days

### Risks
*   **Cross-Tenant Leakage:** A client could potentially access another tenant's project media.

### Testing Strategy
*   **Automated Tests:** Run API calls using client keys and assert that calls requesting other projects fail.
*   **Manual Verification:** Log in as a client and verify that only matching project files are displayed.

### Rollback Strategy
*   Disable the client portal routes and redirect clients to contact coordinators directly.

---

## Milestone 6: Digital Invitations
### Goals
*   Establish the drag-and-drop website builder with dynamic preview frames and template loaders.
*   Support custom domains, mapping slugs like `slug.ryzion.app` via custom DNS routes.
*   Enable guest lists, RSVP collection, and custom layouts.

### Dependencies
*   Milestone 5 (Client Portal)

### Files Affected
*   [builder.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/builder.tsx)
*   [builder-sections.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/builder-sections.tsx)
*   [invitation-views.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/invitation-views.tsx)
*   [$public_slug.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/routes/$public_slug.tsx)

### Estimated Complexity
*   **Complexity:** High (Complex layout updates)
*   **Duration:** 14 Days

### Risks
*   **CSS Conflicts:** Guest site styling templates could conflict with global application styles.

### Testing Strategy
*   **Automated Tests:** Run layout snapshot validation tests on guest site templates.
*   **Manual Verification:** Edit page settings in the builder and check that changes appear on the live site.

### Rollback Strategy
*   Serve static templates and disable dynamic content editing until rendering issues are resolved.

---

## Milestone 7: Gallery Delivery
### Goals
*   Implement secure file uploads to Backblaze B2 using signed PUT URLs.
*   Implement database-scoped organizational storage quotas.
*   Process uploaded files by generating thumbnails and WebP/AVIF images.

### Dependencies
*   Milestone 3 (Billing & Pricing CMS)

### Files Affected
*   [storage.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/storage.functions.ts)
*   [provider.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/storage/provider.ts)
*   [backblaze.provider.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/storage/backblaze.provider.ts)
*   [gallery.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/gallery.tsx)

### Estimated Complexity
*   **Complexity:** High (Secure file uploads and quotas)
*   **Duration:** 12 Days

### Risks
*   **Memory Overhead:** Compressing large photography uploads can cause backend servers to run out of memory.

### Testing Strategy
*   **Automated Tests:** Upload test files, confirm metadata, and verify that quotas block oversized uploads.
*   **Manual Verification:** Upload files through the gallery component and check that processing jobs run.

### Rollback Strategy
*   Revert to using local storage or standard Supabase buckets, bypassing B2 direct transfers.

---

## Milestone 8: AI Copilot
### Goals
*   Connect the AI Copilot to OpenRouter, using standard prompt contexts for event coordinators.
*   Implement rate limits on the SQL `rate_limits` table.
*   Enable AI copy generation in the website builder.

### Dependencies
*   Milestone 6 (Digital Invitations)

### Files Affected
*   [ai.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/ai.functions.ts)
*   [ai-gateway.server.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/ai-gateway.server.ts)
*   [ai.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/ai.tsx)

### Estimated Complexity
*   **Complexity:** Medium
*   **Duration:** 10 Days

### Risks
*   **API Outages:** Downtime with OpenRouter would block AI-dependent features.

### Testing Strategy
*   **Automated Tests:** Mock OpenRouter responses to test copy generation prompts and verify rate limiting.
*   **Manual Verification:** Test the AI assistant in the panel and check that limits prevent spam.

### Rollback Strategy
*   Disable AI generation buttons in the UI and display static placeholder text.

---

## Milestone 9: Mobile Optimization
### Goals
*   Optimize the application layout to be fully responsive on mobile.
*   Enable mobile calendar scheduling and check-in attendance features.
*   Configure PWA assets and push notifications.

### Dependencies
*   Milestone 4 (Studio CRM)

### Files Affected
*   [shell.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/shell.tsx)
*   [calendar.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/calendar.tsx)
*   [styles.css](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/styles.css)

### Estimated Complexity
*   **Complexity:** Low
*   **Duration:** 8 Days

### Risks
*   **UI Issues:** Responsive changes could inadvertently break desktop layouts.

### Testing Strategy
*   **Automated Tests:** Run layout testing on simulated iOS and Android viewports.
*   **Manual Verification:** Load pages on actual mobile devices and verify sidebar operations.

### Rollback Strategy
*   Revert responsive CSS changes and serve the standard layout format.

---

## Milestone 10: Analytics & Audit
### Goals
*   Generate daily storage rollup statistics.
*   Implement platform-level security event logging and audit trails.
*   Track MRR (Monthly Recurring Revenue) dashboards for administration.

### Dependencies
*   Milestone 3 (Billing & Pricing CMS)

### Files Affected
*   [analytics.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/analytics.functions.ts)
*   [analytics.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/analytics.tsx)
*   [security-events.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/security-events.functions.ts)

### Estimated Complexity
*   **Complexity:** Medium
*   **Duration:** 10 Days

### Risks
*   **Performance Hit:** Heavy aggregation queries could slow down database performance.

### Testing Strategy
*   **Automated Tests:** Verify that mutations write matching rows to the audit logs.
*   **Manual Verification:** Perform actions like role changes and check that the audit panel displays the logs.

### Rollback Strategy
*   Disable the audit trigger functions in PostgreSQL to reduce query load.

---

## Milestone 11: Production Release
### Goals
*   Prepare the production build, compile typecheck systems, and run Playwright tests.
*   Enable database backup routines.
*   De-activate developer banners and verify settings in `payments-guard.server.ts`.

### Dependencies
*   Milestones 1 to 10.

### Files Affected
*   [payments-guard.server.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/payments-guard.server.ts)
*   [DEPLOYMENT.md](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/DEPLOYMENT.md)
*   [ENVIRONMENTS.md](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/ENVIRONMENTS.md)

### Estimated Complexity
*   **Complexity:** Low
*   **Duration:** 7 Days

### Risks
*   **Config Issues:** Environment variable mistakes could connect staging systems to production data.

### Testing Strategy
*   **Automated Tests:** Run all playwright and integration test suites.
*   **Manual Verification:** Check the final production domain to confirm that the dev banner is hidden and payment connections work.

### Rollback Strategy
*   Redeploy the previous deployment branch to staging for diagnostics.
