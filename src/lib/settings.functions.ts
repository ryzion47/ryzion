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

export const getSubscriptionDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuthAllowExpired])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: profile, error: pErr } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    if (pErr || !profile?.current_organization_id) {
      return { plan: "FREE" };
    }
    const { data: org, error: oErr } = await supabase
      .from("organizations")
      .select("plan")
      .eq("id", profile.current_organization_id)
      .single();
    if (oErr || !org) {
      return { plan: "FREE" };
    }
    return { plan: org.plan || "FREE" };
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
