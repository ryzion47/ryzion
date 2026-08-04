import { test, expect } from "@playwright/test";

/*
 * SKIPPED — this suite was written for the older two-step signup flow
 * (registration → /welcome portal selection → studio form) and its
 * subsequent CRM/lead/proposal UI.  The current flow is payment-first
 * (Razorpay opens immediately, onboarded_at populated on checkout, /welcome
 * skipped).  The Section 7 Playwright suite covers the current gatekeeping
 * + checkout + signup paths.
 *
 * To reintroduce owner-and-staff workflow coverage, this file needs a
 * full rewrite against the new signup.tsx and CRM UI.
 */
test.describe.skip("Studio Staff and Client End-to-End Workflow Verification", () => {
  const randomSuffix = Math.floor(Math.random() * 100000);
  const staffEmail = "suresh@demo.com";
  const staffPassword = "Staff@12345";
  const ownerEmail = "studio@demo.com";
  const ownerPassword = "Studio@12345";
  const clientEmail = `client_user_${randomSuffix}@test.com`;
  const clientPassword = "ClientPassword@12345";

  test.beforeAll(async ({ playwright }) => {
    // 1. Seed demo database users
    const context = await playwright.request.newContext();
    const response = await context.get("/api/public/seed-demo");
    expect(response.ok()).toBeTruthy();
    await context.dispose();
  });

  test("should allow owner, staff, and converted client to log in and work", async ({ page }) => {
    page.on('console', msg => console.log('BROWSER LOG:', msg.type(), msg.text()));

    // Disable animations for E2E stability and execution speed
    await page.addStyleTag({
      content: `
        *, *::before, *::after {
          transition-duration: 0s !important;
          animation-duration: 0s !important;
          transition-delay: 0s !important;
          animation-delay: 0s !important;
        }
      `
    });

    // 2. OWNER LOGIN CHECK
    await page.goto("/login");
    await page.waitForTimeout(1000); // wait for hydration

    await page.fill('input[type="email"]', ownerEmail);
    await page.fill('input[type="password"]', ownerPassword);
    await page.click('button:has-text("Create account"), button[type="submit"]');

    // Wait for redirect to Dashboard
    await expect(page).toHaveURL(/.*app$/, { timeout: 15000 });
    
    // Log out
    await page.goto("/login"); // going to login should redirect or log out if we clear storage
    await page.evaluate(() => localStorage.clear());
    await page.goto("/login");
    await page.waitForTimeout(1000);

    // 3. STAFF LOGIN
    await page.fill('input[type="email"]', staffEmail);
    await page.fill('input[type="password"]', staffPassword);
    await page.click('button:has-text("Create account"), button[type="submit"]');

    // Wait for redirect to Dashboard
    await expect(page).toHaveURL(/.*app$/, { timeout: 15000 });
    await page.waitForTimeout(2000);

    // 4. STAFF CREATES LEAD IN CRM
    await page.goto("/app/crm");
    await page.waitForTimeout(2000);

    await page.click('button:has-text("New lead")');
    await page.waitForSelector('input[placeholder="Priya × Arjun"]');
    
    const leadName = `Staff Lead ${randomSuffix}`;
    await page.fill('input[placeholder="Priya × Arjun"]', leadName);
    await page.fill('input[placeholder="hello@example.com"]', clientEmail);
    await page.fill('input[placeholder="+91…"]', "+919876543210");
    await page.fill('input[placeholder="Bangalore"]', "Bangalore");
    await page.fill('input[placeholder="250000"]', "180000");
    
    await page.click('button:has-text("Create lead")');
    // Wait for the dialog to close completely
    await page.waitForSelector('h3:has-text("New lead")', { state: "detached" });
    await page.waitForTimeout(1000);

    // Verify lead is visible
    await expect(page.locator(`text=${leadName}`)).toBeVisible();

    // 5. STAFF CONVERTS THE LEAD TO CLIENT WITH CUSTOM PASSWORD
    await page.click(`text=${leadName}`);
    await page.waitForSelector('button:has-text("Convert to client")');
    await page.click('button:has-text("Convert to client")');
    
    // Fill client login credentials info
    await page.fill('input[placeholder="Auto-generated if empty"]', clientPassword);
    await page.waitForSelector('button:has-text("Create Login")');
    await page.click('button:has-text("Create Login")');

    // Wait for credentials block and success copy button
    await page.waitForSelector('button:has-text("Copy credentials")', { timeout: 15000 });
    
    // Close Drawer
    await page.keyboard.press("Escape");
    await page.waitForSelector('aside', { state: "detached" });

    // Log out staff
    await page.evaluate(() => localStorage.clear());
    await page.goto("/login");
    await page.waitForTimeout(1000);

    // 6. CLIENT PORTAL LOGIN & VIEW VERIFICATION
    await page.fill('input[type="email"]', clientEmail);
    await page.fill('input[type="password"]', clientPassword);
    await page.click('button:has-text("Create account"), button[type="submit"]');

    // Wait for redirect to client portal
    await page.goto("/app/client-portal");
    await page.waitForTimeout(2000);

    // Verify client workspace header
    await expect(page.locator('text=Ryzion Client Workspace').first()).toBeVisible({ timeout: 10000 });
  });
});
