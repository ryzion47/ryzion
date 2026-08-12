import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  requireSupabaseAuth,
  // Viewing the plan, paying for it and recording the payment must keep working
  // after a trial expires — they are the only way out of the lock.
  requireSupabaseAuthAllowExpired,
} from "@/integrations/supabase/auth-middleware";

const PreferencesSchema = z.object({
  two_factor: z.boolean(),
  portal_branding: z.boolean(),
  auto_invoicing: z.boolean(),
  marketplace_listing: z.boolean(),
  copilot_enabled: z.boolean(),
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
    return data;
  });

export const updateStudioSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        studio: z.string().max(120).optional(),
        full_name: z.string().max(120).optional(),
        legal_name: z.string().max(200).nullable().optional(),
        gstin: z.string().max(20).nullable().optional(),
        phone: z.string().max(30).nullable().optional(),
        address: z.string().max(400).nullable().optional(),
        website: z.string().max(200).nullable().optional(),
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
    return row;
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

    const { data: org, error: oErr } = await supabase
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
    const { data: sub } = await supabase
      .from("subscriptions")
      .select("status, renews_at, subscription_date, amount, founder_status")
      .eq("studio_id", orgId)
      .maybeSingle();

    // storage_gb is the total allocation once an add-on has been bought, and 0 when none
    // has — see resolveStorageAllowanceMb. The plan's own included GB is read alongside it
    // so the UI can show what a top-up would be adding to.
    const [{ data: studio }, { data: planRow }] = await Promise.all([
      supabase.from("studios").select("storage_gb").eq("id", orgId).maybeSingle(),
      supabase
        .from("plans")
        .select("storage_included_gb")
        .eq("code", plan.toUpperCase())
        .maybeSingle(),
    ]);

    const renewsAt = sub?.renews_at ?? null;
    const msRemaining = renewsAt ? new Date(renewsAt).getTime() - Date.now() : null;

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
      storageGb: typeof studio?.storage_gb === "number" ? studio.storage_gb : null,
      includedStorageGb: planRow?.storage_included_gb ?? null,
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

    // Everything below this line is a system-of-record write, so it runs as
    // service_role rather than on the caller's JWT. The signature above is what
    // authorises it. Migration 20260808000000 deliberately leaves `plan`,
    // `trial_ends_at` and the subscriptions/ledger/history tables unwritable by
    // owners -- otherwise a user could forge the very records that document what
    // they paid, which is exactly the hole that migration closes.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin;

    // supabase-js resolves with `{ error }` instead of throwing, so the bare
    // try/catch blocks these writes used to sit in caught nothing and discarded
    // every failure. 11 captured payments left zero history rows that way.
    const recordFailures: string[] = [];
    const record = async (label: string, op: PromiseLike<{ error: unknown }>) => {
      const { error } = await op;
      if (error) {
        recordFailures.push(label);
        console.error(`[subscriptions] ${label} write failed:`, error);
      }
    };

    const { data: profile, error: pErr } = await supabase
      .from("profiles")
      .select("email, current_organization_id")
      .eq("id", userId)
      .single();
    if (pErr || !profile?.current_organization_id) {
      throw new Error("No organization found");
    }

    const orgId = profile.current_organization_id;
    const planUpper = data.plan.toUpperCase();

    // 2. Update organization & studio tables.
    // trial_ends_at is cleared here: the trial is over because they paid, and a
    // stale timestamp would re-lock the workspace the moment it passed.
    const { error: uErr } = await admin
      .from("organizations")
      .update({
        plan: planUpper,
        trial_ends_at: null,
        settings: {
          is_paid: true,
        },
      })
      .eq("id", orgId);
    if (uErr) {
      throw new Error(`Failed to update organization plan: ${uErr.message}`);
    }

    // The 30s cache would otherwise keep the workspace locked after payment.
    const { invalidateSubscriptionState } = await import("./subscription.server");
    invalidateSubscriptionState(userId);

    await record("studios.plan", admin.from("studios").update({ plan: planUpper }).eq("id", orgId));

    // 3. Pricing was resolved in step 1b — the same `pricing` / `finalPrice` that the
    //    order was verified against, so what gets recorded is what Razorpay confirmed.

    // 4. Upsert Active Subscription Record
    const { data: existingSub } = await admin
      .from("subscriptions")
      .select("id")
      .eq("studio_id", orgId)
      .maybeSingle();

    const fullSubPayload = {
      studio_id: orgId,
      plan: planUpper,
      status: "Active",
      renews_at: new Date(
        Date.now() + (billingPeriod === "yearly" ? 365 : 30) * 86400000,
      ).toISOString(),
      updated_at: new Date().toISOString(),
      amount: finalPrice,
      original_price: finalPrice,
      discount: pricing.originalPrice - finalPrice,
      final_price: finalPrice,
      founder_status: pricing.founderStatus,
      subscription_date: new Date().toISOString(),
    };

    // Fallback payload without promotion columns for environments where
    // migration 20260722120000_promotions_and_billing.sql hasn't been applied yet.
    const basicSubPayload = {
      studio_id: orgId,
      plan: planUpper,
      status: "Active",
      renews_at: fullSubPayload.renews_at,
      updated_at: fullSubPayload.updated_at,
      amount: finalPrice,
    };

    async function persistSub(payload: any) {
      if (existingSub) {
        return admin.from("subscriptions").update(payload).eq("id", existingSub.id);
      }
      return admin.from("subscriptions").insert(payload);
    }

    let subRes = await persistSub(fullSubPayload);
    if (subRes.error && /column .* does not exist|Could not find the/i.test(subRes.error.message)) {
      console.warn(
        "[subscriptions] promotion columns missing; falling back to basic payload:",
        subRes.error.message,
      );
      subRes = await persistSub(basicSubPayload);
    }
    if (subRes.error) {
      console.error("[subscriptions] insert/update failed:", subRes.error);
      throw new Error(`Failed to persist subscription: ${subRes.error.message}`);
    }

    // 4. Sync selected_plan in invitation_accounts
    await record(
      "invitation_accounts.selected_plan",
      admin
        .from("invitation_accounts")
        .update({
          selected_plan: planUpper === "CREATOR" ? "STANDARD" : "PREMIUM",
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId),
    );

    // 5. Subscription History
    await record(
      "subscription_history",
      admin.from("subscription_history").insert({
        studio_id: orgId,
        user_id: userId,
        new_plan: planUpper,
        action: "upgrade",
        reason: "Self-service online checkout",
        performed_by: userId,
      }),
    );

    // 6. Billing Ledger
    await record(
      "billing_ledgers",
      admin.from("billing_ledgers").insert({
        user_id: userId,
        studio_id: orgId,
        amount: finalPrice,
        type: "debit",
        description: `Plan Upgrade Checkout: ${planUpper} Tier`,
      }),
    );

    // 7. Audit Event
    await record(
      "audit_events",
      admin.from("audit_events").insert({
        user_id: userId,
        event_type: "subscription_upgrade",
        details: {
          new_plan: planUpper,
          reason: "Self-service online checkout",
          performed_by: userId,
        },
      }),
    );

    if (recordFailures.length) {
      // The plan is live and the money is taken -- do not fail the request. But
      // these are the rows finance reconciles against, so make the gap loud.
      console.error(
        `[subscriptions] plan ${planUpper} activated for org ${orgId} with missing records:`,
        recordFailures.join(", "),
      );
    }

    return { ok: true, plan: planUpper, recordFailures };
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

  const { STORAGE_TIERS } = await import("./pricing.config");
  const tier = STORAGE_TIERS.find((s) => s.id === packId.toLowerCase());
  if (!tier) return null;
  // Matches how signup prices a yearly add-on: twelve months less the 25% annual discount.
  const price =
    billing === "yearly" && tier.priceMonthly > 0
      ? Math.round(tier.priceMonthly * 12 * 0.75)
      : tier.priceMonthly;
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
      .select("storage_gb, plan")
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
    const newTotalGb = currentGb + pack.sizeGb;

    const { error: upErr } = await supabaseAdmin
      .from("studios")
      .update({ storage_gb: newTotalGb })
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
        description: `Storage add-on: ${pack.sizeGb} GB (${billing})`,
      }),
    );

    await record(
      "audit_events",
      supabaseAdmin.from("audit_events").insert({
        user_id: userId,
        event_type: "storage_addon_purchase",
        details: {
          pack: packId,
          size_gb: pack.sizeGb,
          billing,
          amount: pack.price,
          previous_gb: currentGb,
          new_total_gb: newTotalGb,
        },
      }),
    );

    return { ok: true, addedGb: pack.sizeGb, totalGb: newTotalGb, amount: pack.price };
  });
