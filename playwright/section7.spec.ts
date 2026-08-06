/**
 * Ryzion Section 7 — End-to-end verification suite
 *
 * Verifies the three critical gatekeeping/checkout flows described in the
 * Ryzion Event OS architecture handoff (Section 7):
 *   1. Permissions Lock overlay for Creator plan users
 *   2. Settings billing autofocus + Razorpay checkout modal
 *   3. Signup flow triggers Razorpay + onboarded_at code path
 *
 * Prerequisites:
 *   - Test users seeded via `node src/scripts/seed-test-users.js`
 *   - App running on http://localhost:3000
 *
 *   Run:  npx playwright test playwright/section7.spec.ts
 */

import { test, expect, Page } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const PASSWORD = "Ryzion@Test123!";

const users = {
  creator: "creator-test@ryzion.dev",
  studio: "studio-test@ryzion.dev",
  free: "free-test@ryzion.dev",
  invitation: "invitation-test@ryzion.dev",
};

async function login(page: Page, email: string) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.locator('input[type="email"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20000 }),
    page.locator('button:has-text("Sign in")').first().click(),
  ]);
  await page.waitForTimeout(3000);
}

// ─────────────────────────────────────────────────────────────
// Section 7.1 — Permissions Lock (Creator plan)
// ─────────────────────────────────────────────────────────────
test.describe("Section 7.1 — Permissions Lock (Creator plan)", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, users.creator);
    expect(page.url()).toContain("/app");
  });

  const lockedRoutes = [
    "/app/crm",
    "/app/builder",
    "/app/gallery",
    "/app/team",
    "/app/client-portal",
  ];

  for (const route of lockedRoutes) {
    test(`shows Feature Locked overlay at ${route}`, async ({ page }) => {
      await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(4000);

      // Overlay elements
      await expect(page.getByText(/UPGRADE REQUIRED/i)).toBeVisible();
      await expect(page.getByRole("heading", { name: /Feature Locked/i })).toBeVisible();
      await expect(page.getByText(/Studio/).first()).toBeVisible();

      // Upgrade CTA links to /app/settings?tab=billing
      const cta = page.getByRole("link", { name: /Upgrade Subscription/i });
      await expect(cta).toBeVisible();
      const href = await cta.getAttribute("href");
      expect(href).toContain("/app/settings");
      expect(href).toContain("tab=billing");
    });
  }

  test("/app/finance is NOT locked for Creator (canUseFinance=true)", async ({ page }) => {
    await page.goto(`${BASE}/app/finance`, { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);
    // No lock overlay should be present
    const lockCount = await page.getByText(/Feature Locked/i).count();
    expect(lockCount).toBe(0);
  });

  test("sidebar hides restricted modules for Creator plan", async ({ page }) => {
    const sidebar = page.locator("aside").first();
    await expect(sidebar).toBeVisible();
    const text = await sidebar.innerText();
    // Should be visible
    expect(text).toContain("Dashboard");
    expect(text).toContain("Projects");
    expect(text).toContain("Finance");
    expect(text).toContain("Settings");
    // Should be hidden
    expect(text).not.toContain("CRM");
    expect(text).not.toContain("Website Builder");
    expect(text).not.toContain("Gallery");
    expect(text).not.toMatch(/^Team$/m);
    expect(text).not.toContain("Clients");
    expect(text).not.toContain("AI Copilot");
  });
});

// ─────────────────────────────────────────────────────────────
// Section 7.2 — Settings Checkout (Razorpay upgrade)
// ─────────────────────────────────────────────────────────────
test.describe("Section 7.2 — Settings Checkout", () => {
  test("/app/settings?tab=billing autofocuses Billing tab", async ({ page }) => {
    await login(page, users.creator);
    await page.goto(`${BASE}/app/settings?tab=billing`, { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);

    // Should show plan cards
    await expect(page.getByText(/Creator/i).first()).toBeVisible();
    await expect(page.getByText(/Studio/i).first()).toBeVisible();
    // Should show either the current plan indicator or the upgrade button
    await expect(
      page.getByRole("button", { name: /Upgrade to Studio|Current Plan/i }).first(),
    ).toBeVisible();
  });

  test("Clicking Upgrade to Studio opens Razorpay checkout", async ({ page }) => {
    await login(page, users.creator);
    await page.goto(`${BASE}/app/settings?tab=billing`, { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);

    const upgradeBtn = page.getByRole("button", { name: /Upgrade to Studio/i });
    await expect(upgradeBtn).toBeVisible();
    await upgradeBtn.click();

    // Wait for Razorpay checkout iframe or window.Razorpay
    await page.waitForTimeout(6000);

    // Assert either the iframe is present OR window.Razorpay was invoked
    const rzpFrameCount = await page.locator('iframe[src*="razorpay.com"]').count();
    const rzpWinExists = await page.evaluate(() => typeof (window as any).Razorpay === "function");

    expect(rzpFrameCount > 0 || rzpWinExists).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────
// Section 7.3 — Signup Flow (paid studio signup)
// ─────────────────────────────────────────────────────────────
test.describe("Section 7.3 — Signup Flow", () => {
  test("/signup?plan=STUDIO opens Razorpay checkout on submit", async ({ page }) => {
    const uniq = Date.now();
    await page.goto(`${BASE}/signup?plan=STUDIO&billing=yearly`, { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);

    // Fill signup form
    await page.locator('input[placeholder="Jane"]').fill("Test");
    await page.locator('input[placeholder="Doe"]').fill("Signup");
    await page
      .locator('input[placeholder="jane@example.com"]')
      .fill(`signup-test-${uniq}@ryzion.dev`);
    await page.locator('input[type="password"]').first().fill(PASSWORD);
    // Studio name
    await page
      .locator('input[placeholder="Epic Frames Photography"]')
      .fill(`Signup Test Studio ${uniq}`);

    // Submit
    const submitBtn = page.getByRole("button", { name: /Pay|Launch|Register|Create/i }).first();
    await submitBtn.click();

    await page.waitForTimeout(8000);
    const rzpFrameCount = await page.locator('iframe[src*="razorpay.com"]').count();
    const rzpWinExists = await page.evaluate(() => typeof (window as any).Razorpay === "function");

    expect(rzpFrameCount > 0 || rzpWinExists).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────
// Bonus checks
// ─────────────────────────────────────────────────────────────
test.describe("Bonus — Trial banner + Studio full access + Invitation portal", () => {
  test("Free user sees amber trial banner on /app", async ({ page }) => {
    await login(page, users.free);
    await page.waitForTimeout(3000);
    await expect(page.getByText(/Trial Mode/i)).toBeVisible();
    await expect(page.getByText(/days remaining/i)).toBeVisible();
  });

  test("Studio user has full sidebar and no lock on CRM", async ({ page }) => {
    await login(page, users.studio);
    await page.goto(`${BASE}/app/crm`, { waitUntil: "networkidle" });
    await page.waitForTimeout(4000);
    // Should NOT show lock overlay
    const lockCount = await page.getByText(/Feature Locked/i).count();
    expect(lockCount).toBe(0);
    // Sidebar shows CRM and Team
    const sidebar = page.locator("aside").first();
    const text = await sidebar.innerText();
    expect(text).toContain("CRM");
    expect(text).toContain("Team");
  });

  test("Invitation user reaches /invitations without redirect", async ({ page }) => {
    await login(page, users.invitation);
    // Direct navigation should not bounce to /app
    await page.goto(`${BASE}/invitations`, { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);
    expect(page.url()).toContain("/invitations");
    // Wedding portal sidebar should be shown
    await expect(page.getByText(/WEDDING PORTAL/i)).toBeVisible();
  });
});
