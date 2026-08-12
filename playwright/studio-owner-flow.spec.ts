import { test, expect } from "@playwright/test";

/*
 * SKIPPED — this suite was written for the older two-step signup flow
 * (registration → /welcome portal selection → studio form).  The current
 * flow is payment-first (Razorpay opens immediately, onboarded_at is
 * populated on checkout success, /welcome is skipped).  The Section 7
 * Playwright suite at playwright/section7.spec.ts already covers the new
 * signup + upgrade + gatekeeping paths against the current UI.
 *
 * To reintroduce coverage of the multi-step onboarding + lead / proposal /
 * client-conversion flows, this file needs a full rewrite against the new
 * signup.tsx and CRM UI (drivers: Razorpay iframe automation limitations).
 */
test.describe.skip("Studio Owner End-to-End Workspace Flow", () => {
  const randomSuffix = Math.floor(Math.random() * 100000);
  const ownerEmail = `studio_owner_${randomSuffix}@test.com`;
  const ownerPassword = "Password@12345";
  const studioName = `Testing Studio ${randomSuffix}`;

  test("should register, onboard, manage leads, convert clients, and send proposals", async ({
    page,
  }) => {
    page.on("console", (msg) => console.log("BROWSER LOG:", msg.type(), msg.text()));

    // Disable animations for E2E stability and execution speed
    await page.addStyleTag({
      content: `
        *, *::before, *::after {
          transition-duration: 0s !important;
          animation-duration: 0s !important;
          transition-delay: 0s !important;
          animation-delay: 0s !important;
        }
      `,
    });

    // 1. SIGNUP WITH 12-MONTH PLAN SELECTED
    await page.goto("/signup?plan=STUDIO&billing=yearly");
    await page.waitForTimeout(1000); // wait for hydration

    await page.fill('input[placeholder="John"]', "Test");
    await page.fill('input[placeholder="Doe"]', "Owner");
    await page.fill('input[placeholder="you@domain.com"]', ownerEmail);
    await page.locator('input[type="password"]').first().fill(ownerPassword);
    await page.locator('input[type="password"]').last().fill(ownerPassword);
    await page.locator('input[type="checkbox"]').first().check();

    // Submit Signup
    await page.click('button:has-text("Create account")');

    // Wait for redirect to welcome portal selection page
    await expect(page).toHaveURL(/.*welcome/, { timeout: 15000 });
    await page.waitForTimeout(2000); // wait for hydration

    // 2. WELCOME PORTAL SELECTION
    // Click "Continue" on the Business / Studio card
    await page.locator('button:has-text("Continue")').first().click();
    await page.waitForTimeout(500);

    // Fill Studio Form details
    await page.fill('input[placeholder="e.g. Dream Wedding Films"]', studioName);
    await page.click('button[type="submit"]');

    // Wait for redirect to onboarding wizard
    await expect(page).toHaveURL(/.*onboarding/, { timeout: 15000 });
    await page.waitForTimeout(2000);

    // 3. ONBOARDING WIZARD
    // Step 0: Company Information
    await page.fill('input[placeholder="e.g. Kriya Studios"]', studioName);
    await page.click('button:has-text("Photography Studio")');
    await page.click('button:has-text("Continue")');
    await page.waitForTimeout(500);

    // Step 1: Role
    await page.click('button:has-text("Owner / Admin")');
    await page.click('button:has-text("Continue")');
    await page.waitForTimeout(500);

    // Step 2: Services
    await page.click('button:has-text("Continue")');
    await page.waitForTimeout(500);

    // Step 3: Team & volume
    await page.click('button:has-text("Continue")');
    await page.waitForTimeout(500);

    // Step 4: Optional Modules
    await page.click('button:has-text("Continue")');
    await page.waitForTimeout(500);

    // Step 5: Plan Summary
    await page.click('button:has-text("Finish setup")');

    // Wait for redirect to Dashboard
    await expect(page).toHaveURL(/.*app$/, { timeout: 15000 });
    await page.waitForTimeout(2000);

    // 4. CRM LEADS GENERATION (5 LEADS)
    // Navigate to CRM
    await page.goto("/app/crm");
    await page.waitForTimeout(2000);

    for (let i = 1; i <= 5; i++) {
      await page.click('button:has-text("New lead")');
      await page.waitForSelector('input[placeholder="Priya × Arjun"]');

      await page.fill('input[placeholder="Priya × Arjun"]', `Couple Lead ${i}`);
      await page.fill(
        'input[placeholder="hello@example.com"]',
        `couple_lead_${i}_${randomSuffix}@test.com`,
      );
      await page.fill('input[placeholder="+91…"]', `+91999999999${i}`);
      await page.fill('input[placeholder="Bangalore"]', `Test City ${i}`);
      await page.fill('input[placeholder="250000"]', "150000");

      await page.click('button:has-text("Create lead")');
      // Wait for dialog to close completely
      await page.waitForSelector('h3:has-text("New lead")', { state: "detached" });
      await page.waitForTimeout(1000);
    }

    // Verify 5 leads exist
    await expect(page.locator("text=Couple Lead 1")).toBeVisible();
    await expect(page.locator("text=Couple Lead 2")).toBeVisible();
    await expect(page.locator("text=Couple Lead 3")).toBeVisible();
    await expect(page.locator("text=Couple Lead 4")).toBeVisible();
    await expect(page.locator("text=Couple Lead 5")).toBeVisible();

    // 5. CONVERT 2 LEADS TO CLIENTS
    // Convert Lead 1
    await page.click("text=Couple Lead 1");
    await page.waitForSelector('button:has-text("Convert to client")');
    await page.click('button:has-text("Convert to client")');
    await page.waitForSelector('button:has-text("Create Login")');
    await page.click('button:has-text("Create Login")');
    // Wait for conversion completion (Copy credentials button shows up)
    await page.waitForSelector('button:has-text("Copy credentials")', { timeout: 15000 });
    // Close Drawer
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1000);

    // Convert Lead 2
    await page.click("text=Couple Lead 2");
    await page.waitForSelector('button:has-text("Convert to client")');
    await page.click('button:has-text("Convert to client")');
    await page.waitForSelector('button:has-text("Create Login")');
    await page.click('button:has-text("Create Login")');
    await page.waitForSelector('button:has-text("Copy credentials")', { timeout: 15000 });
    // Close Drawer
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1000);

    // 6. CREATE AND SEND PROPOSAL TO CONVERTED CLIENT 1
    await page.goto("/app/proposals");
    await page.waitForTimeout(2000);

    await page.click('button:has-text("New Proposal")');
    await page.waitForSelector("select");

    // Select linked lead
    await page.selectOption("select", { label: `Couple Lead 1 (Test City 1)` });

    // Fill description and rate
    await page.fill(
      'input[placeholder="Traditional Video, Drone shots…"]',
      "Full photography and videography wedding package",
    );
    await page.fill('input[placeholder="250000"]', "150000");

    // Save
    await page.click('button:has-text("Save Proposal")');

    // Wait for it to be saved and redirected to list view
    await page.waitForSelector('button:has-text("New Proposal")');
    await page.waitForTimeout(1000);

    // Click "Send Quote" button to client
    await page.click('button:has-text("Send Quote")');

    // Verify status badge changed to SENT
    await expect(page.locator('span:has-text("sent")').first()).toBeVisible({ timeout: 10000 });
  });
});
