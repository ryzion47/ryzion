import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getInvitationAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data, error } = await supabaseAdmin
      .from("invitation_accounts")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;
    return data ?? null;
  });

const UpdateInvitationInput = z.object({
  brideName: z.string().min(1),
  groomName: z.string().min(1),
  eventDate: z.string(),
  slug: z.string().min(2),
});

export const updateInvitationAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => UpdateInvitationInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // Check slug uniqueness (if changing slug)
    const { data: extSlug } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("slug", data.slug.trim().toLowerCase())
      .neq("user_id", userId)
      .maybeSingle();

    if (extSlug) {
      throw new Error("This URL slug is already taken by another couple.");
    }

    const { error } = await supabaseAdmin
      .from("invitation_accounts")
      .update({
        bride_name: data.brideName.trim(),
        groom_name: data.groomName.trim(),
        event_date: data.eventDate,
        slug: data.slug.trim().toLowerCase(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);

    if (error) throw error;
    return { ok: true };
  });

const CreateOrderInput = z.object({
  plan: z.enum(["STANDARD", "PREMIUM"]),
});

export const createInvitationOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CreateOrderInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: acc, error: accErr } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", userId)
      .single();

    if (accErr || !acc) {
      throw new Error("No invitation account found. Please onboard first.");
    }

    const amount = data.plan === "STANDARD" ? 499 : 899;
    const razorpayOrderId = "order_" + Math.random().toString(36).substring(2, 15);

    const { data: order, error: orderErr } = await supabaseAdmin
      .from("invitation_orders")
      .insert({
        invitation_account_id: acc.id,
        plan: data.plan,
        amount,
        payment_status: "pending",
        razorpay_order_id: razorpayOrderId,
      })
      .select("*")
      .single();

    if (orderErr || !order) {
      throw new Error(orderErr?.message ?? "Failed to create order");
    }

    return order;
  });

const VerifyPaymentInput = z.object({
  orderId: z.string(),
  razorpayPaymentId: z.string(),
});

export const verifyInvitationPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => VerifyPaymentInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // Get the order
    const { data: order, error: orderErr } = await supabaseAdmin
      .from("invitation_orders")
      .select("*, invitation_accounts(user_id)")
      .eq("id", data.orderId)
      .single();

    if (orderErr || !order) {
      throw new Error("Order not found");
    }

    // Verify ownership
    const inviteOwner = (order as any).invitation_accounts?.user_id;
    if (inviteOwner !== userId) {
      throw new Error("Access denied: Order ownership mismatch");
    }

    // Update order
    const { error: updErr } = await supabaseAdmin
      .from("invitation_orders")
      .update({
        payment_status: "paid",
        razorpay_payment_id: data.razorpayPaymentId,
        paid_at: new Date().toISOString(),
      })
      .eq("id", order.id);

    if (updErr) throw updErr;

    // Update account
    const { error: accErr } = await supabaseAdmin
      .from("invitation_accounts")
      .update({
        payment_status: "paid",
        selected_plan: order.plan,
      })
      .eq("id", order.invitation_account_id);

    if (accErr) throw accErr;

    return { ok: true };
  });

export const publishInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: acc, error: accErr } = await supabaseAdmin
      .from("invitation_accounts")
      .select("*")
      .eq("user_id", userId)
      .single();

    if (accErr || !acc) {
      throw new Error("Invitation account not found");
    }

    if (acc.payment_status !== "paid") {
      throw new Error("Payment required to publish wedding invitation website.");
    }

    const { error } = await supabaseAdmin
      .from("invitation_accounts")
      .update({
        status: "published",
        published_at: new Date().toISOString(),
      })
      .eq("id", acc.id);

    if (error) throw error;
    return { ok: true };
  });
