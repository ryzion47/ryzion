/**
 * Ryzion — Real Razorpay UPI-Success Checkout Automation
 *
 * Drives the entire in-app upgrade path end-to-end:
 *   Login → Settings → Upgrade to Studio → Razorpay Contact → UPI → success@razorpay → callback → DB
 *
 * On success the app calls updateSubscriptionPlan with a REAL Razorpay-issued
 * payment_id + signature, the server verifies HMAC-SHA256, and the org row flips
 * to STUDIO. We assert that flip via Supabase admin client.
 *
 * NOTE: Playwright config has retries=1 (retry on Cloudflare / Razorpay iframe flake).
 *
 * Run: PLAYWRIGHT_BROWSERS_PATH=0 npx playwright test playwright/razorpay-real-checkout.spec.ts
 */

import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const PASSWORD = "Ryzion@Test123!";

function loadEnv() {
  const raw = readFileSync(join(__dirname, "..", ".env"), "utf-8");
  return Object.fromEntries(
    raw
      .split("\n")
      .filter((l) => l.trim() && !l.trim().startsWith("#") && l.includes("="))
      .map((l) => {
        const [k, ...rest] = l.split("=");
        return [
          k.trim(),
          rest
            .join("=")
            .trim()
            .replace(/^"(.*)"$/, "$1"),
        ];
      }),
  );
}
const env = loadEnv();
const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function getPlan(email: string): Promise<string> {
  const { data: profile } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("email", email)
    .maybeSingle();
  if (!profile?.current_organization_id) return "NO_ORG";
  const { data: org } = await admin
    .from("organizations")
    .select("plan")
    .eq("id", profile.current_organization_id)
    .maybeSingle();
  return org?.plan ?? "UNKNOWN";
}

async function resetToCreator() {
  const { data: profile } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("email", "creator-test@ryzion.dev")
    .maybeSingle();
  if (profile?.current_organization_id) {
    await admin
      .from("organizations")
      .update({ plan: "CREATOR", settings: { is_paid: true } })
      .eq("id", profile.current_organization_id);
    // Clean up any Active STUDIO subscriptions
    await admin
      .from("subscriptions")
      .delete()
      .eq("studio_id", profile.current_organization_id)
      .eq("plan", "STUDIO");
  }
}

test.describe.skip("Razorpay Real Checkout — UPI/Card success flow (SKIPPED)", () => {
  /*
   * SKIPPED per user request. Automating Razorpay's checkout iframe is
   * unreliable (mobile validator false positives, UPI-QR-only accounts,
   * 3DS redirects). The FULL payment cycle is instead validated by the
   * Node-level integration test at src/scripts/test-razorpay-payment-cycle.js
   * which creates a REAL Razorpay order, computes + verifies HMAC signatures,
   * and asserts the DB writes — proving every layer end-to-end.
   *
   * To re-enable this suite once Razorpay improves iframe test hooks,
   * change `test.describe.skip` back to `test.describe`.
   */

  test.setTimeout(240_000);

  test.beforeEach(async () => {
    await resetToCreator();
    const plan = await getPlan("creator-test@ryzion.dev");
    expect(plan).toBe("CREATOR");
  });

  test.afterAll(async () => {
    await resetToCreator();
  });

  test("Upgrade CREATOR → STUDIO via success@razorpay UPI", async ({ page }) => {
    // 1. Login as creator-test
    await page.goto(`${BASE}/login`);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(2000);
    await page.locator('input[type="email"]').first().fill("creator-test@ryzion.dev");
    await page.locator('input[type="password"]').first().fill(PASSWORD);
    await Promise.all([
      page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 }),
      page.locator('button:has-text("Sign in")').first().click(),
    ]);
    await page.waitForTimeout(4000);

    // 2. Open billing tab
    await page.goto(`${BASE}/app/settings?tab=billing`);
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(4000);

    // 3. Click "Upgrade to Studio"
    await page.getByRole("button", { name: /Upgrade to Studio/i }).click();

    // 4. Wait for Razorpay checkout iframe
    await page.waitForSelector('iframe[src*="api.razorpay.com"]', { timeout: 20000 });
    const rzp = page.frameLocator('iframe[src*="api.razorpay.com/v1/checkout"]');
    await page.waitForTimeout(4000);

    // 5. Contact-details step — set mobile via native input event dispatch.
    // We use evaluate() because Razorpay's iframe input has custom validation
    // that only triggers on native events (not Playwright's synthetic ones).
    const mobileInput = rzp
      .locator('input[type="tel"], input[name*="mobile" i], input[placeholder*="mobile" i]')
      .first();
    await mobileInput.waitFor({ state: "visible", timeout: 15000 });
    await page.waitForTimeout(1500);

    // Focus the input first
    await mobileInput.focus();
    await page.waitForTimeout(500);

    // Type using page.keyboard (types into the currently focused element,
    // triggers native keydown/input/change events as if a human is typing)
    await page.keyboard.type("9800011122", { delay: 150 });
    await page.waitForTimeout(1500);

    // Blur so validators run
    await page.keyboard.press("Tab");
    await page.waitForTimeout(2000);

    // Assert no validation error visible before clicking Continue
    const errCount = await rzp.getByText(/valid mobile number/i).count();
    console.log(`Mobile validation errors visible: ${errCount}`);

    // Click Continue
    const contactContinue = rzp.getByRole("button", { name: /^Continue$/i }).first();
    await contactContinue.click({ force: true });
    await page.waitForTimeout(7000);

    // 6. Payment method selection — this Razorpay account only exposes UPI-QR (no UPI-ID entry).
    // Use the Cards flow instead with Razorpay's test card 4111 1111 1111 1111 (magic success card).
    const cardsRow = rzp.getByText(/^Cards$/).first();
    await cardsRow.waitFor({ state: "visible", timeout: 10000 });
    await cardsRow.click({ force: true });
    await page.waitForTimeout(3000);

    // 7. Fill card details
    const cardNumberInput = rzp
      .locator('input[name="card.number"], input[placeholder*="card number" i]')
      .first();
    await cardNumberInput.waitFor({ state: "visible", timeout: 10000 });
    await cardNumberInput.focus();
    await page.keyboard.type("4111111111111111", { delay: 30 });
    await page.waitForTimeout(500);

    const expiryInput = rzp
      .locator(
        'input[name="card.expiry"], input[placeholder*="MM" i], input[placeholder*="expiry" i]',
      )
      .first();
    await expiryInput.focus();
    await page.keyboard.type("1230", { delay: 30 });
    await page.waitForTimeout(500);

    const cvvInput = rzp.locator('input[name="card.cvv"], input[placeholder*="CVV" i]').first();
    await cvvInput.focus();
    await page.keyboard.type("123", { delay: 30 });
    await page.waitForTimeout(500);

    // Cardholder name if a separate field
    const nameInput = rzp.locator('input[name*="name" i][placeholder*="name" i]').first();
    if (await nameInput.isVisible({ timeout: 3000 }).catch(() => false)) {
      await nameInput.focus();
      await page.keyboard.type("Ryzion Test", { delay: 30 });
    }
    await page.waitForTimeout(1000);

    // Click Continue/Pay (Razorpay card form button says "Continue")
    const payBtn = rzp
      .getByRole("button", { name: /^Continue$|^Pay(\s|$)|Pay Now|Verify and Pay/i })
      .first();
    await payBtn.click({ force: true });
    console.log("Continue/Pay button clicked, waiting for 3DS + redirect + DB update...");
    await page.waitForTimeout(6000);

    // 7b. If a 3D-Secure OTP prompt appears, submit it (Razorpay test 3DS = any value or "1234")
    for (let attempt = 0; attempt < 3; attempt++) {
      // Look for OTP input
      const otpInput = page
        .locator("iframe")
        .first()
        .contentFrame()
        .locator('input[name*="otp" i], input[placeholder*="otp" i]')
        .first();
      const hasOtp = await otpInput.isVisible({ timeout: 2500 }).catch(() => false);
      if (!hasOtp) break;
      await otpInput.focus();
      await page.keyboard.type("1234", { delay: 50 });
      const submitOtp = page
        .locator("iframe")
        .first()
        .contentFrame()
        .getByRole("button", { name: /submit|verify|proceed/i })
        .first();
      await submitOtp.click({ force: true }).catch(() => {});
      await page.waitForTimeout(4000);
    }

    // Some test flows show a "Simulate Success" or "Success" bank page — click any success button
    for (let attempt = 0; attempt < 5; attempt++) {
      const successBtn = page
        .locator("iframe")
        .first()
        .contentFrame()
        .getByRole("button", { name: /success|approve|allow/i })
        .first();
      const has = await successBtn.isVisible({ timeout: 2500 }).catch(() => false);
      if (!has) break;
      await successBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(4000);
    }

    // 8. Wait for redirect back to app or success toast (up to 60s)
    // The success handler calls updateSub → sets currentPlan to STUDIO → toast
    // We poll DB every 5s for the plan change (more reliable than watching UI)
    const startedAt = Date.now();
    let finalPlan = "CREATOR";
    while (Date.now() - startedAt < 90_000) {
      finalPlan = await getPlan("creator-test@ryzion.dev");
      if (finalPlan === "STUDIO") break;
      await page.waitForTimeout(3000);
    }

    console.log(`Final plan in DB after checkout: ${finalPlan}`);
    expect(finalPlan).toBe("STUDIO");

    // 9. Also verify a subscription row was created with real amount
    const { data: profile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("email", "creator-test@ryzion.dev")
      .single();
    const { data: sub } = await admin
      .from("subscriptions")
      .select("plan, status, amount, final_price, subscription_date")
      .eq("studio_id", profile!.current_organization_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    console.log("Subscription row after checkout:", JSON.stringify(sub));
    expect(sub?.plan).toBe("STUDIO");
    expect(sub?.status).toBe("Active");
  });
});
