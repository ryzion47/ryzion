import { test, expect } from "@playwright/test";

test.describe("Ryzion Authentication Flows", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
  });

  test("should load premium login page and show modes", async ({ page }) => {
    await expect(page.locator("h2")).toContainText("Sign in to Ryzion");

    // Wait for hydration to register event listeners
    await page.waitForTimeout(1000);

    // Switch to Phone Login
    await page.click("text=Login with Phone OTP");
    await expect(page.locator("h2")).toContainText("Login with Phone");

    // Switch back
    await page.click("text=Sign in with Email & Password");
    await expect(page.locator("h2")).toContainText("Sign in to Ryzion");
  });

  test("signup form requires all fields before enabling payment CTA", async ({ page }) => {
    await page.goto("/signup?plan=STUDIO&billing=yearly");

    // Wait for hydration
    await page.waitForTimeout(1500);

    // Verify the page shows the plan preview
    await expect(page.locator("h2").first()).toContainText(/studio Plan/i);

    // Verify the Pay CTA is present
    const payBtn = page.locator('button:has-text("Pay")').first();
    await expect(payBtn).toBeVisible();

    // Fill only partial info — password required is enforced by the browser's
    // native constraint API on the required inputs.
    await page.fill('input[placeholder="Jane"]', "Jane");
    await page.fill('input[placeholder="Doe"]', "Doe");
    await page.fill('input[placeholder="jane@example.com"]', "new@studio.com");

    // Studio name still missing — HTML5 required should block submission
    await payBtn.click({ trial: false });

    // If browser validation blocked the click, we stay on /signup
    await page.waitForTimeout(1500);
    expect(page.url()).toContain("/signup");
  });
});
