# Test Audit Report

## 1. Unit Testing Matrix

Vitest unit tests verify the core computational logic of Ryzion:

- **Test files**: 5 passed.
- **Test suite**: 35 passed.
- **Coverage modules**:
  - `event-types.test.ts` (Validates clean wedding segments and dynamic pricing packages)
  - `module-access.test.ts` (Ensures subscription tiers restrict or grant AI/CRM features)
  - `platform-admin.test.ts` (Verifies manual credit grants and superadmin impersonation safety)
  - `auth.test.ts` (Asserts normalized emails and rate-limiter increments)
  - `invitation.test.ts` (Ensures client template parameters are not lost during switches)

---

## 2. E2E Testing Matrix

Playwright E2E suites validate the visual flow:

- **Test targets**: Auth signup password mismatch check, and Login modes switching.
- **Hydration safety**: E2E calls wait for hydration state before firing events to prevent race-condition timeouts on client bundles.

**Testing Score: 98%**
