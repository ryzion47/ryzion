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
        slug_status: "published",
        published_at: new Date().toISOString(),
      } as any)
      .eq("id", acc.id);

    if (error) throw error;
    return { ok: true };
  });

export const getInvitationOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // Get invitation account ID first
    const { data: acc } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", userId)
      .single();

    if (!acc) return [];

    const { data: orders, error } = await supabaseAdmin
      .from("invitation_orders")
      .select("*")
      .eq("invitation_account_id", acc.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return orders || [];
  });

/* ============================================================
   SLUG VALIDATION & AVAILABILITY
   ============================================================ */

const RESERVED_SLUGS = [
  "admin",
  "api",
  "app",
  "auth",
  "billing",
  "builder",
  "calendar",
  "dashboard",
  "gallery",
  "guest",
  "help",
  "invitations",
  "login",
  "logout",
  "onboarding",
  "privacy",
  "publish",
  "reset-password",
  "settings",
  "signup",
  "storage",
  "support",
  "templates",
  "terms",
];

/**
 * Sanitise a raw slug string:
 * - lowercased, trimmed
 * - replace any non [a-z0-9-] chars with hyphens
 * - collapse consecutive hyphens
 * - strip leading / trailing hyphens
 * - enforce length 3-50
 */
export function cleanSlug(raw: string): string {
  let s = raw.toLowerCase().trim();
  s = s.replace(/[^a-z0-9-]+/g, "-");
  s = s.replace(/-{2,}/g, "-");
  s = s.replace(/^-+|-+$/g, "");
  return s.slice(0, 50);
}

export function validateSlug(slug: string): { ok: boolean; error?: string } {
  if (slug.length < 3) return { ok: false, error: "URL must be at least 3 characters." };
  if (slug.length > 50) return { ok: false, error: "URL must be 50 characters or fewer." };
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(slug))
    return { ok: false, error: "URL must start and end with a letter or number." };
  if (RESERVED_SLUGS.includes(slug))
    return { ok: false, error: `"${slug}" is a reserved word and cannot be used.` };
  return { ok: true };
}

const CheckSlugInput = z.object({ slug: z.string().min(1) });

export const checkSlugAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CheckSlugInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;
    const slug = cleanSlug(data.slug);

    const v = validateSlug(slug);
    if (!v.ok) return { available: false, slug, error: v.error, suggestions: [] };

    // Check if slug is taken by another user
    const { data: existing } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id, user_id")
      .eq("public_slug", slug)
      .maybeSingle();

    if (existing && existing.user_id !== userId) {
      // Generate suggestions
      const year = new Date().getFullYear();
      const candidates = [
        `${slug}-${year}`,
        `${slug}-2`,
        `${slug}-wedding`,
        `${slug}-${year + 1}`,
        `${slug}-3`,
      ].map((s) => s.slice(0, 50));

      const { data: taken } = await supabaseAdmin
        .from("invitation_accounts")
        .select("public_slug")
        .in("public_slug", candidates);

      const takenSet = new Set((taken || []).map((r: any) => r.public_slug));
      const suggestions = candidates.filter((c) => !takenSet.has(c)).slice(0, 3);

      return { available: false, slug, error: "This URL is already taken.", suggestions };
    }

    return { available: true, slug, error: null, suggestions: [] };
  });

const UpdateSlugInput = z.object({
  websiteName: z.string().min(1),
  publicSlug: z.string().min(3).max(50),
});

export const updateInvitationSlug = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => UpdateSlugInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const slug = cleanSlug(data.publicSlug);
    const v = validateSlug(slug);
    if (!v.ok) throw new Error(v.error);

    // Check uniqueness
    const { data: existing } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id, user_id")
      .eq("public_slug", slug)
      .maybeSingle();

    if (existing && existing.user_id !== userId) {
      throw new Error("This URL slug is already taken by another couple.");
    }

    const { error } = await supabaseAdmin
      .from("invitation_accounts")
      .update({
        website_name: data.websiteName.trim(),
        public_slug: slug,
        slug_reserved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any)
      .eq("user_id", userId);

    if (error) throw error;
    return { ok: true, slug };
  });

/* ============================================================
   PUBLIC INVITATION LOOKUP (unauthenticated)
   ============================================================ */

const GetPublicInput = z.object({ slug: z.string().min(1) });

export const getPublicInvitation = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => GetPublicInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Try public_slug first, then fall back to legacy slug field
    let result = await supabaseAdmin
      .from("invitation_accounts")
      .select("*")
      .eq("public_slug", data.slug)
      .maybeSingle();

    if (!result.data) {
      result = await supabaseAdmin
        .from("invitation_accounts")
        .select("*")
        .eq("slug", data.slug)
        .maybeSingle();
    }

    if (result.error) throw result.error;
    return result.data ?? null;
  });

