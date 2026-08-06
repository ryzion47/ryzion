# Ryzion Testing Audit & Quality Report

**Date:** 2026-07-22  
**Auditor:** Senior QA Engineer (Antigravity AI)  
**Status:** Complete

---

## 1. Project Overview

Ryzion is a full-stack **Event Business Operating System** (evolving from a wedding-centric platform to a generic events platform). The technical stack consists of:

- **Frontend Framework:** React (v19) with TanStack Start (a Vinxi-powered full-stack framework with file-based routing).
- **Styling & Design System:** Tailwind CSS (v4) with Shadcn UI (`new-york` style presets, utilizing Lucide React icons).
- **Router & State Management:** TanStack Router (file-based, with client-side layout gates like `_authenticated.tsx`).
- **Database & Authentication:** Supabase (Postgres database managed via 38 SQL migration files, using Supabase Auth JWTs and SECURITY DEFINER helpers for RLS).
- **Deployment Configuration:** Nitro server engine configured with the `cloudflare-module` preset (destined for Cloudflare Workers/Pages).
- **Payment Gateway:** Razorpay (restricted to development/staging/production environments via `payments-guard.server.ts`).
- **Testing Infrastructure:**
  - **Unit/Integration:** Vitest (runs unit tests on server functions and utilities; configured to run without SSR/Nitro plugins).
  - **End-to-End (E2E):** Playwright (configured to run parallel tests targeting `http://localhost:8080` on Chromium).

---

## 2. Test Execution Results

### Unit & Integration (Vitest)

Unit tests were executed using `npm test`. All tests passed successfully.

| Test File                          | Status     |    Tests    | Duration  | Description                                                                                            |
| :--------------------------------- | :--------- | :---------: | :-------: | :----------------------------------------------------------------------------------------------------- |
| `src/tests/auth.test.ts`           | ✅ Passed  |      3      |   18ms    | User signup validation, duplicate email detection, and client invitation onboarding.                   |
| `src/tests/event-types.test.ts`    | ✅ Passed  |      6      |   32ms    | Verifies first-class event types, event-aware placeholders, and document creation.                     |
| `src/tests/invitation.test.ts`     | ✅ Passed  |     14      |   30ms    | Slug formatting, validation rules, availability checks, and template preservation (BUG-0009).          |
| `src/tests/module-access.test.ts`  | ✅ Passed  |      4      |    5ms    | 6-level permission resolution hierarchy, manual overrides, and profile-disabled modules.               |
| `src/tests/platform-admin.test.ts` | ✅ Passed  |      8      |    9ms    | 플랫폼 관리자 features: suspend/unlock, plans, offline purchase grants, impersonation, module updates. |
| **Total**                          | **Passed** | **35 / 35** | **536ms** | **100% Success Rate**                                                                                  |

### End-to-End (Playwright)

E2E tests were executed using `npm run test:e2e`. The tests failed due to sandbox environment limitations.

- **Total Executed:** 2 tests (`playwright/auth.spec.ts`)
- **Status:** ❌ Failed (Exit Code 1)
- **Root Cause:** The Chromium headless process crashed during launch (`mach_port_rendezvous_mac.cc:159 Check failed: kr == KERN_SUCCESS`). This is a known sandbox/container permission issue on macOS (ARM64) where browser execution is blocked by operating system security policies, rather than a bug in the application code.
- **Tested Features (in theory):**
  1. Loading the premium login page and toggling between credentials and OTP modes.
  2. Validating passwords match on signup.

---

## 3. Coverage Gaps

The codebase has severe testing gaps that expose Ryzion to regression risks, fee leakages, and RLS vulnerabilities.

### A. Untested Server Functions (vinxi/nitro RPCs)

Only **5 out of 24** server function files (approx. **20.8%**) have any unit tests. The following critical modules are **completely untested (0% coverage)**:

| Module                  | Location                                          | Why It Matters / Risk Level                                                                                                         |
| :---------------------- | :------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------- |
| **CRM Leads**           | `src/lib/crm.functions.ts`                        | Handles client lead pipeline entries, stages, and quota limits. Failure could lead to corrupted pipelines or quota bypasses. (High) |
| **Finance & Invoicing** | `src/lib/finance.functions.ts`                    | Manages invoice generation, tax (GST) calculations, and offline payment registration. Failure risks financial discrepancy. (High)   |
| **Storage Uploads**     | `src/lib/storage.functions.ts`                    | Handles R2/B2 secure upload pre-signed URLs and metadata reservations. Vulnerabilities here lead to file exhaustion. (High)         |
| **AI Generation**       | `src/lib/builder.functions.ts` (`generateAiCopy`) | Callout to Gemini API without rate-limits. Exposed to spamming/financial abuse. (High)                                              |
| **Calendar Events**     | `src/lib/calendar.functions.ts`                   | Triggers scheduler and event reminders. Failure breaks appointment bookers. (Medium)                                                |
| **Task Boards**         | `src/lib/tasks.functions.ts`                      | Collaborative todos/worksheets for projects. Regression risks task desynchronization. (Medium)                                      |
| **Team Management**     | `src/lib/team.functions.ts`                       | Staff wages, rosters, and attendance registers. Breaks employee payroll if failed. (Medium)                                         |

### B. Missing Frontend Component & Hook Testing

There are **zero unit or integration tests for the React UI layer**:

- No tests for stateful app components (e.g., custom invitation canvas, CRM kanban board, interactive invoices builder).
- No testing for routing layouts (`src/routes/_authenticated.tsx` client auth gates).
- No testing for custom React hooks like `src/hooks/use-mobile.tsx`.

---

## 4. Code Quality & Bug Risks

A review of the untested source files revealed several logical errors, gaps in multi-tenancy rules, and financial risks.

### 🔴 Risk 1: Multi-Tenancy Data Isolation Bypass (CRM, Finance, Builder)

**Files:** `src/lib/crm.functions.ts`, `src/lib/finance.functions.ts`, `src/lib/builder.functions.ts`  
According to `ARCHITECTURE.md`, Ryzion is shifting to a unified **Organization Tenant Model**. Every business-record must carry an `organization_id` and RLS must filter by `organization_id = current_org()`.

- **The Issue:** In these files, endpoints query and mutate rows using `.eq("owner_id", userId)` instead of relying on the active organization context.
- **Impact:**
  1. In a multi-user studio organization, employees will **not** be able to see, update, delete, or progress leads, invoices, or websites created by other team members, breaking team collaboration.
  2. Newly created leads and invoices do not insert `organization_id` inside their database inserts, leaving them as orphaned or single-user-exclusive entries.

### 🔴 Risk 2: Unbounded API Usage & Cost Exhaustion Threat

**File:** `src/lib/builder.functions.ts`

- **The Issue:** The `generateAiCopy` function invokes `generateText` on the Gemini AI gateway. Unlike `chatWithCopilot` in `src/lib/ai.functions.ts`, which enforces concurrent `ai` and `ai_daily` rate limits via `rate-limit.server.ts`, `generateAiCopy` has **no rate limiter checks**.
- **Impact:** Any authenticated user (including users on a free tier) can invoke `generateAiCopy` thousands of times per minute to write custom scripts. This will exhaust Ryzion's OpenRouter / Gemini API credits, resulting in heavy service billing.

### 🟡 Risk 3: Information Leakage on Server Exceptions

**Files:** `src/lib/crm.functions.ts`, `src/lib/finance.functions.ts`

- **The Issue:** Server functions often throw database-driver exception messages directly to the client bundle (e.g., `if (error) throw new Error(error.message)`).
- **Impact:** When queries violate Postgres constraints (like foreign key failures or type checks), detailed internal details (constraint names, table schemes, database details) are serialized and sent to the client browser. This is an information disclosure vulnerability.

### 🟡 Risk 4: Unauthenticated/Authorization-Bypassed Mutations

**File:** `src/lib/gallery.functions.ts`

- **The Issue:** Functions like `deleteAlbum` and `toggleStar` perform table mutations filtering purely by UUID (e.g., `.delete().eq("id", data.id)`). They lack ownership checks or user validation at the server function handler tier.
- **Impact:** While this relies on Supabase RLS policies to restrict records, a misconfiguration or omission in RLS rules would immediately allow any authenticated user to delete assets or star folders belonging to other organizations. Standard security practices require Defense-in-Depth checks in both the API layer and DB layer.

---

## 5. Priority Recommendations

To address these vulnerabilities, the QA team recommends the following prioritized testing and code changes:

### Phase 1: High Priority (Crucial Fixes & Rate Protection)

1.  **Introduce Rate Limiting on AI Copy Generator:** Wrap `generateAiCopy` in `src/lib/builder.functions.ts` with the rate-limiting middleware used in Chat:
    ```ts
    const hit = await enforce("ai", `user:${context.userId}`);
    if (!hit.allowed) throw new Response("Rate limit exceeded", { status: 429 });
    ```
2.  **Organization Scope Refactoring:** Update `crm.functions.ts`, `finance.functions.ts`, and `builder.functions.ts` to retrieve and write `organization_id` using the current-org helper rather than isolating purely on `owner_id = userId`.
3.  **Sanitize Server Errors:** Update server function catch blocks to return sanitized, user-friendly errors (e.g., `"Could not record payment, please verify billing fields."`) rather than leaking the raw database constraint string `error.message`.

### Phase 2: Medium Priority (Core Test Coverage)

1.  **CRM Leads Integration Tests:** Write tests inside `src/tests/crm.test.ts` to verify lead creation limits (5 for Free, 50 for Creator, Unlimited for Studio) and stage auto-seeding.
2.  **Finance Unit Tests:** Add a `src/tests/finance.test.ts` suite to test invoice sequence number generation (`INV-YYYY-XXXX`), automatic overdue calculations, and GST net calculations.
3.  **Playwright Sandbox Mitigation:** Add `--disable-gpu` and `--no-sandbox` flags, or verify node loopbacks in local testing networks, to bypass Chromium startup crashes inside sandboxed environments.

### Phase 3: Low Priority (Code Quality & Maintenance)

1.  **Extract Shared Test Fixtures:** Extract the duplicated TanStack Start `createServerFn` mocking logic inside `auth.test.ts`, `invitation.test.ts`, `platform-admin.test.ts`, and `module-access.test.ts` into a dry helper file (e.g., `src/tests/helpers.ts`).
2.  **E2E Scenario Extensions:** Once unit coverage is established, expand Playwright tests to cover full user routing journeys (Signup ➔ Onboarding ➔ Dashboard ➔ CRM pipeline movement).
