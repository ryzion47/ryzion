import { test, expect } from "@playwright/test";

test.describe("Ryzion Authentication Flows", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("http://localhost:8080/login");
  });

  test("should load premium login page and show modes", async ({ page }) => {
    await expect(page.locator("h2")).toContainText("Sign in to Ryzion");
    
    // Switch to Phone Login
    await page.click("text=Login with Phone OTP");
    await expect(page.locator("h2")).toContainText("Login with Phone");

    // Switch back
    await page.click("text=Sign in with Email & Password");
    await expect(page.locator("h2")).toContainText("Sign in to Ryzion");
  });

  test("should validate passwords match on signup page", async ({ page }) => {
    await page.goto("http://localhost:8080/signup");
    await page.fill('input[placeholder="John"]', "John");
    await page.fill('input[placeholder="Doe"]', "Doe");
    await page.fill('placeholder="you@studio.com"', "new@studio.com");
    await page.fill('input[type="password"]', "securepwd1");
    await page.click('button:has-text("Create account")');

    // Expect password verification error
    const errorText = await page.locator("text=Passwords do not match").textContent();
    expect(errorText).toBeTruthy();
  });
});
