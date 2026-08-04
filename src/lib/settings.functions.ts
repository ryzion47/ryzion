import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
  .inputValidator((d) =>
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
  .inputValidator((d) => z.object({ preferences: PreferencesSchema }).parse(d))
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
  .middleware([requireSupabaseAuth])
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

export const createSubscriptionUpgradeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ plan: z.string(), billing: z.enum(["monthly", "yearly"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;

    const planId = data.plan.toLowerCase(); // creator or studio
    const billingPeriod = data.billing; // monthly or yearly
    const { resolvePromotion } = await import("./promotion");
    const pricing = resolvePromotion(planId, billingPeriod);
    const amount = pricing.finalPrice;

    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    let razorpayOrderId = "order_" + Math.random().toString(36).substring(2, 15);

    try {
      const auth = typeof btoa !== "undefined"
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
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    plan: z.string(),
    billing: z.enum(["monthly", "yearly"]),
    orderId: z.string(),
    razorpayPaymentId: z.string(),
    razorpaySignature: z.string().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1. Verify Razorpay signature
    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keySecret } = assertPaymentEnv();

    const isProd = (process.env.VITE_APP_ENV ?? "development").toLowerCase() === "production";

    if (isProd || (data.razorpaySignature && data.razorpaySignature !== "signature_mock")) {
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
    }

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

    // 2. Update organization & studio tables
    const { error: uErr } = await supabase
      .from("organizations")
      .update({
        plan: planUpper,
        settings: {
          is_paid: true,
        },
      })
      .eq("id", orgId);
    if (uErr) {
      throw new Error(`Failed to update organization plan: ${uErr.message}`);
    }

    try {
      await supabase
        .from("studios")
        .update({ plan: planUpper })
        .eq("id", orgId);
    } catch {
      /* ignore */
    }

    // 3. Resolve plan pricing dynamically using promotion module
    const planId = data.plan.toLowerCase(); // creator or studio
    const billingPeriod = data.billing; // monthly or yearly
    const { resolvePromotion } = await import("./promotion");
    const pricing = resolvePromotion(planId, billingPeriod);
    const finalPrice = pricing.finalPrice;

    // 4. Upsert Active Subscription Record
    const { data: existingSub } = await supabase
      .from("subscriptions")
      .select("id")
      .eq("studio_id", orgId)
      .maybeSingle();

    const subPayload = {
      studio_id: orgId,
      plan: planUpper,
      status: "Active",
      renews_at: new Date(Date.now() + (billingPeriod === "yearly" ? 365 : 30) * 86400000).toISOString(),
      updated_at: new Date().toISOString(),
      amount: finalPrice,
      original_price: finalPrice,
      discount: pricing.originalPrice - finalPrice,
      final_price: finalPrice,
      founder_status: pricing.founderStatus,
      subscription_date: new Date().toISOString(),
    };

    if (existingSub) {
      await supabase.from("subscriptions").update(subPayload).eq("id", existingSub.id);
    } else {
      await supabase.from("subscriptions").insert(subPayload);
    }

    // 4. Sync selected_plan in invitation_accounts
    try {
      await supabase
        .from("invitation_accounts")
        .update({
          selected_plan: planUpper === "CREATOR" ? "STANDARD" : "PREMIUM",
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
    } catch {
      /* ignore */
    }

    // 5. Subscription History
    try {
      await supabase.from("subscription_history").insert({
        studio_id: orgId,
        user_id: userId,
        new_plan: planUpper,
        action: "upgrade",
        reason: "Self-service online checkout",
        performed_by: userId,
      });
    } catch {
      /* ignore */
    }

    // 6. Billing Ledger
    try {
      await supabase.from("billing_ledgers").insert({
        user_id: userId,
        studio_id: orgId,
        amount: finalPrice,
        type: "debit",
        description: `Plan Upgrade Checkout: ${planUpper} Tier`,
      });
    } catch {
      /* ignore */
    }

    // 7. Audit Event
    try {
      await supabase.from("audit_events").insert({
        user_id: userId,
        event_type: "subscription_upgrade",
        details: {
          new_plan: planUpper,
          reason: "Self-service online checkout",
          performed_by: userId,
        },
      });
    } catch {
      /* ignore */
    }

    return { ok: true, plan: planUpper };
  });
