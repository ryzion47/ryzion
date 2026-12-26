import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { gstinProblem, normalizeGstin } from "./gst";
import {
  requireSupabaseAuth,
  // Viewing the plan, paying for it and recording the payment must keep working
  // after a trial expires — they are the only way out of the lock.
  requireSupabaseAuthAllowExpired,
} from "@/integrations/supabase/auth-middleware";
import { phoneProblem, websiteProblem, normalizeWebsite } from "./contact-validation";

const PreferencesSchema = z.object({
  two_factor: z.boolean(),
  portal_branding: z.boolean(),
  auto_invoicing: z.boolean(),
  marketplace_listing: z.boolean(),
  copilot_enabled: z.boolean(),
  // Client photo downloads from the portal. Optional: profiles saved before it existed don't
  // have it, and a missing value means on (see client-downloads.server).
  client_downloads: z.boolean().optional(),
});

export const getStudioSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select(
        "id,email,full_name,studio,company_type,legal_name,gstin,phone,address,website,preferences,avatar_url,recommended_plan",
      )
      .eq("id", context.userId)
      .maybeSingle();
    if (error) throw new Response(error.message, { status: 400 });
    if (!data) return data;
    // Show the name clients actually see. The field used to show the profile's own copy, so
    // editing it looked saved while the portal kept the old workspace name.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { readWorkspace } = await import("./workspace-name.server");
    const ws = await readWorkspace(supabaseAdmin, context.userId).catch(() => null);
    return ws?.name ? { ...data, studio: ws.name } : data;
  });

export const updateStudioSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        studio: z.string().max(120).optional(),
        full_name: z.string().max(120).optional(),
        legal_name: z.string().max(200).nullable().optional(),
        gstin: z
          .string()
          .max(20)
          .nullable()
          .optional()
          .transform((v) => (v ? normalizeGstin(v) : v))
          .superRefine((v, ctx) => {
            const problem = v ? gstinProblem(v) : null;
            if (problem) ctx.addIssue({ code: "custom", message: problem });
          }),
        phone: z
          .string()
          .max(30)
          .nullable()
          .optional()
          .superRefine((v, ctx) => {
            const problem = phoneProblem(v);
            if (problem) ctx.addIssue({ code: "custom", message: problem });
          }),
        address: z.string().max(400).nullable().optional(),
        website: z
          .string()
          .max(200)
          .nullable()
          .optional()
          .superRefine((v, ctx) => {
            const problem = websiteProblem(v);
            if (problem) ctx.addIssue({ code: "custom", message: problem });
          })
          .transform((v) => (v ? normalizeWebsite(v) : v)),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("profiles")
      .update(data)
      .eq("id", context.userId)
      .select("*")
      .single();
    if (error) throw new Response(error.message, { status: 400 });

    // The studio name is the workspace's name too: that is what the client portal, shared-link
    // previews and the sidebar show. Saving only the profile left clients seeing the old name.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { renameWorkspace } = await import("./workspace-name.server");
    let workspaceRenamed: boolean | null;
    try {
      workspaceRenamed = await renameWorkspace(supabaseAdmin, context.userId, data.studio);
    } catch (e) {
      throw new Response((e as Error).message, { status: 400 });
    }
    return { ...row, workspaceRenamed };
  });

export const updatePreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ preferences: PreferencesSchema }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("profiles")
      .update({ preferences: data.preferences })
      .eq("id", context.userId)
      .select("preferences")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return row;
  });

/**
 * Derives the billing cycle from the span the subscription was sold for.
 *
 * The subscriptions table records `renews_at` as +30 or +365 days (see
 * updateSubscriptionPlan) but never stores which of the two was bought, so the span is
 * the only evidence there is. 180 days is the midpoint — far enough from both that a
 * few days of clock skew or a manually edited renewal date cannot flip the answer.
 */
export function deriveBillingPeriod(
  subscriptionDate: string | null | undefined,
  renewsAt: string | null | undefined,
): "monthly" | "yearly" | null {
  if (!subscriptionDate || !renewsAt) return null;
  const days = (new Date(renewsAt).getTime() - new Date(subscriptionDate).getTime()) / 86400000;
  if (!Number.isFinite(days) || days <= 0) return null;
  return days >= 180 ? "yearly" : "monthly";
}

export const getSubscriptionDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuthAllowExpired])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    // Read plan/subscription via the service-role client. The owner-scoped RLS
    // client cannot read organizations.plan (the column is withheld from the
    // `authenticated` grant — see 20260808000000), so it silently fell back to
    // FREE here even for paid workspaces. The org is still established from the
    // caller's own profile, so this stays scoped to their workspace.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const empty = {
      plan: "FREE",
      status: null as string | null,
      billingPeriod: null as "monthly" | "yearly" | null,
      purchasedAt: null as string | null,
      renewsAt: null as string | null,
      daysRemaining: null as number | null,
      amount: null as number | null,
      founderStatus: false,
      storageGb: null as number | null,
      includedStorageGb: null as number | null,
      storageExpiresAt: null as string | null,
    };

    const { data: profile, error: pErr } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    if (pErr || !profile?.current_organization_id) {
      return empty;
    }
    const orgId = profile.current_organization_id;

    const { data: org, error: oErr } = await supabaseAdmin
      .from("organizations")
      .select("plan")
      .eq("id", orgId)
      .single();
    if (oErr || !org) {
      return empty;
    }
    const plan = org.plan || "FREE";

    // Everything below is display detail. A workspace can be on a plan with no
    // subscriptions row (superadmin grants, seeded data, a trial), so every one of these
    // reads degrades to null rather than failing the whole call — the plan itself is
    // what the page cannot render without.
    const { data: sub } = await supabaseAdmin
      .from("subscriptions")
      .select("status, renews_at, subscription_date, amount, founder_status")
      .eq("studio_id", orgId)
      .maybeSingle();

    // storage_gb is the total allocation once an add-on has been bought, and 0 when none
    // has — see resolveStorageAllowanceMb. The plan's own included GB is read alongside it
    // so the UI can show what a top-up would be adding to.
    const [{ data: studio }, { data: planRow }] = await Promise.all([
      supabaseAdmin
        .from("studios")
        .select("storage_gb, storage_expires_at")
        .eq("id", orgId)
        .maybeSingle(),
      supabaseAdmin
        .from("plans")
        .select("storage_included_gb")
        .eq("code", plan.toUpperCase())
        .maybeSingle(),
    ]);

    const renewsAt = sub?.renews_at ?? null;
    const msRemaining = renewsAt ? new Date(renewsAt).getTime() - Date.now() : null;

    // A lapsed add-on is no longer the studio's allowance — the upload path reverts it to the
    // plan's included GB (resolveUserPermissions), so the page must show the same number rather
    // than the storage_gb they no longer have. storageExpiresAt is returned so the UI can show
    // the renewal date and prompt a renewal.
    const { isStorageAddonActive } = await import("./permissions");
    const storageActive = isStorageAddonActive(studio?.storage_gb, studio?.storage_expires_at);

    return {
      plan,
      status: sub?.status ?? null,
      billingPeriod: deriveBillingPeriod(sub?.subscription_date, renewsAt),
      purchasedAt: sub?.subscription_date ?? null,
      renewsAt,
      daysRemaining:
        msRemaining === null ? null : Math.max(0, Math.ceil(msRemaining / (24 * 60 * 60 * 1000))),
      amount: sub?.amount ?? null,
      founderStatus: sub?.founder_status ?? false,
      storageGb: storageActive ? (studio!.storage_gb as number) : null,
      includedStorageGb: planRow?.storage_included_gb ?? null,
      storageExpiresAt: studio?.storage_expires_at ?? null,
    };
  });

/**
 * Trial state for the paywall UI.
 *
 * Allow-expired by necessity: this is what a locked-out workspace renders. It
 * reports the lock, it does not enforce it — enforcement is in the middleware,
 * so a client that ignores this response still gets nothing back from any
 * workspace function.
 */
export const getTrialStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuthAllowExpired])
  .handler(async ({ context }) => {
    const { getSubscriptionState } = await import("./subscription.server");
    const state = await getSubscriptionState(context.userId);

    const msRemaining = state.trialEndsAt
      ? new Date(state.trialEndsAt).getTime() - Date.now()
      : null;

    return {
      plan: state.plan,
      trialEndsAt: state.trialEndsAt,
      isExpired: state.isExpired && !state.isSuperadmin && !state.isInvitation,
      daysRemaining:
        msRemaining === null ? null : Math.max(0, Math.ceil(msRemaining / (24 * 60 * 60 * 1000))),
    };
  });

export const createSubscriptionUpgradeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuthAllowExpired])
  .validator((d) => z.object({ plan: z.string(), billing: z.enum(["monthly", "yearly"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;

    const planId = data.plan.toLowerCase(); // creator or studio
    const billingPeriod = data.billing; // monthly or yearly
    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(planId, billingPeriod, {}, offerActive, promotions);
    const amount = pricing.finalPrice;

    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    let razorpayOrderId = "order_" + Math.random().toString(36).substring(2, 15);

    try {
      const auth =
        typeof btoa !== "undefined"
          ? btoa(`${keyId}:${keySecret}`)
          : Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const response = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${auth}`,
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100),
          currency: "INR",
          receipt: `upg_${Math.random().toString(36).substring(2, 10)}`,
          // Server-authored and unreachable from the browser. updateSubscriptionPlan
          // reads these back from Razorpay to confirm what was actually bought, rather
          // than trusting the plan/billing the client hands it. See
          // assertOrderMatchesPurchase in payments-guard.server.ts.
          notes: {
            plan: planId,
            billing: billingPeriod,
            user_id: userId,
          },
        }),
      });
      if (response.ok) {
        const rzpOrder = await response.json();
        if (rzpOrder?.id) {
          razorpayOrderId = rzpOrder.id;
        }
      } else {
        const errText = await response.text();
        console.warn("[razorpay] Failed to create Razorpay upgrade order:", errText);
        throw new Error(`Razorpay order creation failed: ${errText}`);
      }
    } catch (err: any) {
      console.error("[razorpay] Error calling Razorpay API:", err.message);
      throw err;
    }

    return {
      razorpayOrderId,
      amount,
      razorpayKeyId: keyId,
    };
  });

export const updateSubscriptionPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuthAllowExpired])
  .validator((d) =>
    z
      .object({
        plan: z.string(),
        billing: z.enum(["monthly", "yearly"]),
        orderId: z.string(),
        razorpayPaymentId: z.string(),
        razorpaySignature: z.string(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1. Verify Razorpay signature — signature is ALWAYS required (no dev bypass)
    const { assertPaymentEnv, assertOrderMatchesPurchase } =
      await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    if (!data.razorpaySignature) {
      throw new Error("Missing payment signature for verification");
    }
    const crypto = await import("crypto");
    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(data.orderId + "|" + data.razorpayPaymentId)
      .digest("hex");
    if (expectedSignature !== data.razorpaySignature) {
      throw new Error("Payment signature verification failed");
    }

    // 1b. Verify what was actually bought.
    // The signature proves the payment is real; it says nothing about the plan. Price
    // is recomputed here from the client's own plan/billing, so those values have to be
    // checked against the order Razorpay holds before a single rupee of entitlement is
    // granted. Resolved up here (rather than at the persistence step below) precisely so
    // the expected amount exists before anything is written.
    const planId = data.plan.toLowerCase(); // creator or studio
    const billingPeriod = data.billing; // monthly or yearly
    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(planId, billingPeriod, {}, offerActive, promotions);
    const finalPrice = pricing.finalPrice;

    const rzpAuth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const orderRes = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(data.orderId)}`,
      { headers: { Authorization: `Basic ${rzpAuth}` } },
    );
    if (!orderRes.ok) {
      console.error(
        `[payments] could not fetch order ${data.orderId} from Razorpay:`,
        orderRes.status,
        await orderRes.text(),
      );
      // Fail closed. An order we cannot read is an order we cannot trust.
      throw new Error("Payment could not be verified against the order on record.");
    }
    assertOrderMatchesPurchase(await orderRes.json(), {
      orderId: data.orderId,
      plan: planId,
      billing: billingPeriod,
      userId,
      amountPaise: Math.round(finalPrice * 100),
    });

    // Turn the verified payment into entitlement. Extracted to subscription-grant.server so
    // the Razorpay webhook (the fallback for a checkout the browser never completes) settles a
    // plan through the exact same writes — the two paths can never diverge. All writes run as
    // service_role: migration 20260808000000 leaves plan / trial_ends_at / the subscription,
    // ledger and history tables unwritable by owners, so a user cannot forge what they paid.
    const { grantPlanUpgrade } = await import("./subscription-grant.server");
    return await grantPlanUpgrade({
      userId,
      plan: planId,
      billing: billingPeriod,
      finalPrice,
      originalPrice: pricing.originalPrice,
      founderStatus: pricing.founderStatus,
      reason: "Self-service online checkout",
      source: "checkout",
      razorpayOrderId: data.orderId,
      razorpayPaymentId: data.razorpayPaymentId,
    });
  });

// ─────────────────────────────────────────────────────────────────────────────
// Storage add-ons
// ─────────────────────────────────────────────────────────────────────────────
// Until now extra storage could only be bought during signup, bundled into the plan
// order (auth.functions.ts). A studio that filled up afterwards had no way to buy more —
// the two buttons on the Storage page were not wired to anything. These two functions are
// that path, and they follow the plan-upgrade contract exactly: the price is resolved
// server-side, written into server-authored Razorpay notes, and re-verified against the
// order Razorpay holds before a single GB is granted.

/**
 * Resolves a storage pack's size and price for a billing cycle.
 *
 * Prefers the storage_pricing_packs row so the Control Center stays authoritative, and
 * falls back to STORAGE_TIERS when the table has not been seeded — the same precedence
 * the pricing page uses. Yearly is the row's own price_yearly rather than a multiplier,
 * because that column is what the page quotes.
 */
async function resolveStoragePack(packId: string, billing: "monthly" | "yearly") {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: rows } = await supabaseAdmin
    .from("storage_pricing_packs")
    .select("code, size_gb, price_monthly, price_yearly")
    .eq("active", true);

  const row = (rows || []).find((r: any) => String(r.code).toLowerCase() === packId.toLowerCase());
  if (row) {
    const price = billing === "yearly" ? row.price_yearly : row.price_monthly;
    return { sizeGb: row.size_gb as number, price: price as number };
  }

  const { STORAGE_TIERS, storageChargePrice } = await import("./pricing.config");
  const tier = STORAGE_TIERS.find((s) => s.id === packId.toLowerCase());
  if (!tier) return null;
  // Matches how signup prices a yearly add-on: twelve months less the standard annual discount.
  const price =
    tier.priceMonthly > 0 ? storageChargePrice(tier.priceMonthly, billing) : tier.priceMonthly;
  return { sizeGb: tier.sizeGb, price };
}

/**
 * The cycle a studio is actually on, from its own subscription record.
 *
 * Deliberately not taken from the client: billing decides the price, and a browser that
 * could name its own cycle could buy a year of storage for a month's money.
 */
async function resolveStudioBilling(orgId: string): Promise<"monthly" | "yearly"> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: sub } = await supabaseAdmin
    .from("subscriptions")
    .select("subscription_date, renews_at")
    .eq("studio_id", orgId)
    .maybeSingle();
  return deriveBillingPeriod(sub?.subscription_date, sub?.renews_at) ?? "monthly";
}

async function requireOrgId(supabase: any, userId: string): Promise<string> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("current_organization_id")
    .eq("id", userId)
    .single();
  if (error || !profile?.current_organization_id) {
    throw new Error("No organization found");
  }
  return profile.current_organization_id as string;
}

// Locked, not allow-expired. The exceptions to the trial lock exist so a locked-out
// workspace can stop being locked out — see the plan, pay for it, record the payment.
// Buying storage is not a way out of the lock, so an expired trial has no business
// reaching it: that studio needs a plan, not more GB. (subscription.wiring.test.ts
// asserts this list stays deliberate, and caught these two when they were permissive.)
export const createStorageAddonOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ pack: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const orgId = await requireOrgId(supabase, userId);

    const packId = data.pack.toLowerCase();
    const billing = await resolveStudioBilling(orgId);
    const pack = await resolveStoragePack(packId, billing);
    if (!pack) {
      throw new Error(`Unknown storage pack "${data.pack}".`);
    }
    if (!(pack.price > 0)) {
      // -1 is the quote-only 5 TB tier. Nothing to charge, so nothing to sell here.
      throw new Error("That storage tier is quote-only. Contact sales to arrange it.");
    }

    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Basic ${auth}` },
      body: JSON.stringify({
        amount: Math.round(pack.price * 100),
        currency: "INR",
        receipt: `stg_${Math.random().toString(36).substring(2, 10)}`,
        // Server-authored and unreachable from the browser. confirmStorageAddonPurchase
        // reads these back from Razorpay to confirm what was bought. `type` is what stops
        // a plan order being redeemed as storage, or the ₹199 pack as the ₹2,800 one.
        notes: {
          type: "storage_addon",
          pack: packId,
          billing,
          user_id: userId,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.warn("[razorpay] Failed to create storage add-on order:", errText);
      throw new Error(`Razorpay order creation failed: ${errText}`);
    }

    const rzpOrder = await response.json();
    if (!rzpOrder?.id) {
      throw new Error("Razorpay did not return an order id.");
    }

    return {
      razorpayOrderId: rzpOrder.id as string,
      amount: pack.price,
      sizeGb: pack.sizeGb,
      billing,
      razorpayKeyId: keyId,
    };
  });

export const confirmStorageAddonPurchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        pack: z.string(),
        orderId: z.string(),
        razorpayPaymentId: z.string(),
        razorpaySignature: z.string(),
        // A renewal extends the current add-on's cycle without adding more GB; a top-up (the
        // default) adds the pack's GB on top. Keeping them distinct is what stops a renewal
        // silently stacking another 1 TB onto the allocation.
        renew: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const orgId = await requireOrgId(supabase, userId);

    const { assertPaymentEnv, assertOrderMatchesStorageAddon } =
      await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    // 1. The signature proves the payment is real and belongs to this order.
    const crypto = await import("crypto");
    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(data.orderId + "|" + data.razorpayPaymentId)
      .digest("hex");
    if (expectedSignature !== data.razorpaySignature) {
      throw new Error("Payment signature verification failed");
    }

    // 2. It says nothing about what was bought, so the price is recomputed from the
    //    server's own view of the pack and cycle, then checked against the order.
    const packId = data.pack.toLowerCase();
    const billing = await resolveStudioBilling(orgId);
    const pack = await resolveStoragePack(packId, billing);
    if (!pack || !(pack.price > 0)) {
      throw new Error("Payment could not be verified against the order on record.");
    }

    const rzpAuth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const orderRes = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(data.orderId)}`,
      { headers: { Authorization: `Basic ${rzpAuth}` } },
    );
    if (!orderRes.ok) {
      console.error(
        `[payments] could not fetch storage order ${data.orderId} from Razorpay:`,
        orderRes.status,
        await orderRes.text(),
      );
      // Fail closed. An order we cannot read is an order we cannot trust.
      throw new Error("Payment could not be verified against the order on record.");
    }
    assertOrderMatchesStorageAddon(await orderRes.json(), {
      orderId: data.orderId,
      pack: packId,
      billing,
      userId,
      amountPaise: Math.round(pack.price * 100),
    });

    // 3. Grant the storage. As with the plan path, entitlement rows are written as
    //    service_role — migration 20260808000000 deliberately puts them out of an
    //    owner's reach so nobody can forge the record of what they paid for.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: studio } = await supabaseAdmin
      .from("studios")
      .select("storage_gb, plan, storage_expires_at")
      .eq("id", orgId)
      .maybeSingle();

    // studios.storage_gb is the TOTAL allocation once non-zero, not the add-on on its own
    // (resolveStorageAllowanceMb returns it verbatim, and signup writes 500 + the pack).
    // So a top-up has to start from whatever the studio is entitled to today, which is the
    // plan's included GB while no add-on has been bought yet.
    let currentGb = typeof studio?.storage_gb === "number" ? studio.storage_gb : 0;
    if (currentGb <= 0) {
      const { data: planRow } = await supabaseAdmin
        .from("plans")
        .select("storage_included_gb")
        .eq("code", String(studio?.plan || "").toUpperCase())
        .maybeSingle();
      currentGb = planRow?.storage_included_gb || 0;
    }

    // Add-ons are cycle-bound (migration 20261014000000). computeStorageGrant decides whether
    // this adds GB (top-up) or just extends the clock (renewal), and when the new cycle starts.
    const { computeStorageGrant } = await import("./permissions");
    const isRenewal = data.renew === true;
    const { newTotalGb, newExpiresAt } = computeStorageGrant({
      currentGb,
      packGb: pack.sizeGb,
      isRenewal,
      billing,
      currentExpiresAt: studio?.storage_expires_at,
    });

    const { error: upErr } = await supabaseAdmin
      .from("studios")
      .update({ storage_gb: newTotalGb, storage_expires_at: newExpiresAt })
      .eq("id", orgId);
    if (upErr) {
      // The money is taken and the grant failed: this must be loud and must not be
      // reported to the customer as success.
      console.error(`[storage] failed to grant ${pack.sizeGb} GB to org ${orgId}:`, upErr);
      throw new Error(
        "Payment succeeded but the storage could not be added. Contact support with your payment id.",
      );
    }

    const { invalidateSubscriptionState } = await import("./subscription.server");
    invalidateSubscriptionState(userId);

    // Finance reconciles against these two, so a failure here is logged rather than
    // thrown — the customer has their storage and must not see an error for it.
    const record = async (label: string, op: PromiseLike<{ error: unknown }>) => {
      const { error } = await op;
      if (error) console.error(`[storage] ${label} write failed:`, error);
    };

    await record(
      "billing_ledgers",
      supabaseAdmin.from("billing_ledgers").insert({
        user_id: userId,
        studio_id: orgId,
        amount: pack.price,
        type: "debit",
        description: isRenewal
          ? `Storage renewal: ${pack.sizeGb} GB (${billing})`
          : `Storage add-on: ${pack.sizeGb} GB (${billing})`,
      }),
    );

    await record(
      "audit_events",
      supabaseAdmin.from("audit_events").insert({
        user_id: userId,
        event_type: isRenewal ? "storage_addon_renewal" : "storage_addon_purchase",
        details: {
          pack: packId,
          size_gb: pack.sizeGb,
          billing,
          amount: pack.price,
          previous_gb: currentGb,
          new_total_gb: newTotalGb,
          renew: isRenewal,
          expires_at: newExpiresAt,
        },
      }),
    );

    return {
      ok: true,
      addedGb: isRenewal ? 0 : pack.sizeGb,
      totalGb: newTotalGb,
      amount: pack.price,
      expiresAt: newExpiresAt,
      renewed: isRenewal,
    };
  });
