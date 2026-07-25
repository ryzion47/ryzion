# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.spec.ts >> Ryzion Authentication Flows >> should validate passwords match on signup page
- Location: playwright\auth.spec.ts:23:3

# Error details

```
Test timeout of 30000ms exceeded while running "beforeEach" hook.
```

```
Error: page.goto: net::ERR_ABORTED; maybe frame was detached?
Call log:
  - navigating to "http://127.0.0.1:8080/login", waiting until "load"

```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | 
  3  | test.describe("Ryzion Authentication Flows", () => {
  4  |   test.beforeEach(async ({ page }) => {
> 5  |     await page.goto("/login");
     |                ^ Error: page.goto: net::ERR_ABORTED; maybe frame was detached?
  6  |   });
  7  | 
  8  |   test("should load premium login page and show modes", async ({ page }) => {
  9  |     await expect(page.locator("h2")).toContainText("Sign in to Ryzion");
  10 | 
  11 |     // Wait for hydration to register event listeners
  12 |     await page.waitForTimeout(1000);
  13 | 
  14 |     // Switch to Phone Login
  15 |     await page.click("text=Login with Phone OTP");
  16 |     await expect(page.locator("h2")).toContainText("Login with Phone");
  17 | 
  18 |     // Switch back
  19 |     await page.click("text=Sign in with Email & Password");
  20 |     await expect(page.locator("h2")).toContainText("Sign in to Ryzion");
  21 |   });
  22 | 
  23 |   test("should validate passwords match on signup page", async ({ page }) => {
  24 |     await page.goto("/signup");
  25 | 
  26 |     // Wait for hydration to register React event listeners on controlled inputs
  27 |     await page.waitForTimeout(1000);
  28 | 
  29 |     await page.fill('input[placeholder="John"]', "John");
  30 |     await page.fill('input[placeholder="Doe"]', "Doe");
  31 |     await page.fill('input[placeholder="you@domain.com"]', "new@studio.com");
  32 | 
  33 |     // Fill mismatching passwords
  34 |     await page.locator('input[type="password"]').first().fill("securepwd1");
  35 |     await page.locator('input[type="password"]').last().fill("differentpwd");
  36 | 
  37 |     // Check terms
  38 |     await page.locator('input[type="checkbox"]').first().check();
  39 | 
  40 |     await page.click('button:has-text("Create account")');
  41 | 
  42 |     // Expect password verification error
  43 |     const errorText = await page.locator("text=Passwords do not match").textContent();
  44 |     expect(errorText).toBeTruthy();
  45 |   });
  46 | });
  47 | 
```