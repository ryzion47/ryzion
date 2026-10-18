import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getInvitationAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => {
    if (typeof d === "string") return d;
    if (d && typeof d === "object") {
      if ("data" in (d as any) && typeof (d as any).data === "string") return (d as any).data;
      if ("targetUserId" in (d as any) && typeof (d as any).targetUserId === "string")
        return (d as any).targetUserId;
    }
    return undefined;
  })
  .handler(async ({ data: targetUserId, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // supabaseAdmin bypasses RLS. targetUserId is caller-supplied, so every lookup
    // below is pinned to context.userId — the caller may address their own account
    // by either its id or their user id, and nothing else.
    const uid = context.userId;

    try {
      if (targetUserId && targetUserId !== context.userId) {
        const { data: byId } = await supabaseAdmin
          .from("invitation_accounts")
          .select("*")
          .eq("id", targetUserId)
          .eq("user_id", context.userId)
          .maybeSingle();

        if (byId) return byId;
      }

      const { data } = await supabaseAdmin
        .from("invitation_accounts")
        .select("*")
        .eq("user_id", uid)
        .maybeSingle();

      if (data) return data;

      // Self-healing: if the user exists but is missing an invitation account, auto-create it
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("full_name, email, user_type")
        .eq("id", uid)
        .maybeSingle();

      if (profile) {
        const { data: lead } = await (supabaseAdmin as any)
          .from("crm_leads")
          .select("couple_name, wedding_date, is_features_unlocked")
          .eq("client_user_id", uid)
          .maybeSingle();

        const coupleNameStr = lead?.couple_name || profile.full_name || "Bride & Groom";

        let bride = "Bride";
        let groom = "Groom";
        const clean = coupleNameStr.trim();
        const splitters = [/\s+&\s+/, /\s+and\s+/i, /\s+\/\s+/, /\s+\+\s+/];
        let splitDone = false;
        for (const splitter of splitters) {
          if (splitter.test(clean)) {
            const parts = clean.split(splitter);
            if (parts.length >= 2) {
              bride = parts[0].trim() || "Bride";
              groom = parts[1].trim() || "Groom";
              splitDone = true;
              break;
            }
          }
        }
        if (!splitDone) {
          const firstSpace = clean.indexOf(" ");
          if (firstSpace !== -1) {
            bride = clean.slice(0, firstSpace).trim() || "Bride";
            groom = clean.slice(firstSpace + 1).trim() || "Groom";
          } else {
            bride = clean || "Bride";
            groom = "Groom";
          }
        }

        const baseSlug =
          coupleNameStr
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "") || "wedding";
        let slug = baseSlug;
        let slugExists = true;
        let counter = 1;
        while (slugExists) {
          const { data: ext } = await supabaseAdmin
            .from("invitation_accounts")
            .select("id")
            .eq("slug", slug)
            .maybeSingle();
          if (!ext) {
            slugExists = false;
          } else {
            slug = `${baseSlug}-${counter}`;
            counter++;
          }
        }

        const eventDate =
          lead?.wedding_date ||
          new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const isPaid = lead?.is_features_unlocked || false;

        const { data: newAccount, error: createErr } = await supabaseAdmin
          .from("invitation_accounts")
          .insert({
            user_id: uid,
            bride_name: bride,
            groom_name: groom,
            event_date: eventDate,
            slug: slug,
            status: "draft",
            payment_status: isPaid ? "paid" : "pending",
          })
          .select()
          .single();

        if (!createErr && newAccount) {
          return newAccount;
        }
      }
    } catch (e) {
      console.error("Self-healing invitation account creation failed:", e);
    }

    // Default fallback invitation account for demo/impersonated users if no row exists in DB
    return {
      id: "demo-invitation-id",
      user_id: uid,
      bride_name: "Bride",
      groom_name: "Groom",
      event_date: "2026-11-20",
      event_type: "WEDDING",
      slug: "wedding-invitation",
      story: "Our beautiful journey together.",
      venue_address: "Enter Venue",
      created_at: new Date().toISOString(),
    };
  });

const UpdateInvitationInput = z.object({
  brideName: z.string().min(1),
  groomName: z.string().min(1),
  eventDate: z.string(),
  slug: z.string().min(2),
  story: z.string().optional(),
  venueAddress: z.string().optional(),
  eventType: z.string().optional(),
});

export const updateInvitationAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => UpdateInvitationInput.parse(d))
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

    const payload: any = {
      bride_name: data.brideName.trim(),
      groom_name: data.groomName.trim(),
      event_date: data.eventDate,
      slug: data.slug.trim().toLowerCase(),
      updated_at: new Date().toISOString(),
    };

    // Defensively update story, venue_address, and event_type if provided
    if (data.story !== undefined) payload.story = data.story;
    if (data.venueAddress !== undefined) payload.venue_address = data.venueAddress;
    if (data.eventType !== undefined) payload.event_type = data.eventType.toUpperCase();

    let updateErr = null;
    try {
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update(payload)
        .eq("user_id", userId);
      updateErr = error;
    } catch {
      // Fallback: If story/venue_address columns don't exist in DB schema yet, drop them and update other fields
      delete payload.story;
      delete payload.venue_address;
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update(payload)
        .eq("user_id", userId);
      updateErr = error;
    }

    if (updateErr) throw updateErr;
    return { ok: true };
  });

const CreateOrderInput = z.object({
  plan: z.enum(["STANDARD", "PREMIUM"]),
  promoCode: z.string().optional(),
});

export const createInvitationOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CreateOrderInput.parse(d))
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

    const planId = data.plan === "STANDARD" ? "starter" : "premium";
    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(
      planId,
      "one-time",
      { couponCode: data.promoCode },
      offerActive,
      promotions,
    );
    const amount = pricing.finalPrice;

    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    let razorpayOrderId = "order_" + globalThis.crypto.randomUUID().replace(/-/g, "");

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
          receipt: `rcpt_${acc.id.slice(0, 8)}`,
        }),
      });
      if (response.ok) {
        const rzpOrder = await response.json();
        if (rzpOrder?.id) {
          razorpayOrderId = rzpOrder.id;
        }
      } else {
        const errText = await response.text();
        console.warn("[razorpay] Failed to create Razorpay server order:", errText);
        throw new Error(`Razorpay order creation failed: ${errText}`);
      }
    } catch (err: any) {
      console.error("[razorpay] Error calling Razorpay API:", err.message);
      throw err;
    }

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

    return {
      ...order,
      razorpayKeyId: keyId,
    };
  });

const VerifyPaymentInput = z.object({
  orderId: z.string(),
  razorpayPaymentId: z.string(),
  razorpaySignature: z.string(),
});

export const verifyInvitationPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => VerifyPaymentInput.parse(d))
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

    // Verify payment signature — signature is ALWAYS required (no dev bypass)
    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keySecret } = assertPaymentEnv();

    if (!data.razorpaySignature) {
      throw new Error("Missing payment signature for verification");
    }
    const crypto = await import("crypto");
    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(order.razorpay_order_id + "|" + data.razorpayPaymentId)
      .digest("hex");
    if (expectedSignature !== data.razorpaySignature) {
      throw new Error("Payment signature verification failed");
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

/**
 * Find a free slug for a Pro bride/groom site, starting from `desired` and suffixing -2, -3…
 * until it collides with no OTHER account's public_slug/slug/bride_slug/groom_slug. Uses limit(1)
 * rather than maybeSingle so a slug that somehow matches more than one row cannot throw.
 */
async function ensureUniqueDualSlug(
  admin: any,
  desired: string,
  selfId: string,
): Promise<string> {
  const baseClean = cleanSlug(desired) || "wedding";
  let candidate = baseClean.length >= 3 ? baseClean : `site-${baseClean}`;
  for (let attempt = 0; attempt < 50; attempt++) {
    const { data } = await admin
      .from("invitation_accounts")
      .select("id")
      .or(
        `public_slug.eq.${candidate},slug.eq.${candidate},builder_document->>bride_slug.eq.${candidate},builder_document->>groom_slug.eq.${candidate}`,
      )
      .neq("id", selfId)
      .limit(1);
    if (!data || data.length === 0) return candidate;
    candidate = cleanSlug(`${baseClean}-${attempt + 2}`);
  }
  return candidate;
}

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

    const updates: Record<string, any> = {
      status: "published",
      slug_status: "published",
      published_at: new Date().toISOString(),
    };

    // Invitation Pro gives the couple two separate, resolvable websites (bride + groom). The public
    // resolver already renders the right variant when a slug matches builder_document.bride_slug /
    // groom_slug (see $public_slug viewType), but nothing ever WROTE those slugs — so the URLs 404'd
    // and the "Pro" feature was advertised but non-functional. Generate and persist them here, once,
    // the first time a premium site is published, derived from the account's public slug.
    if (acc.selected_plan === "PREMIUM") {
      const doc = ((acc.builder_document as any) ?? {}) as Record<string, any>;
      if (!doc.bride_slug || !doc.groom_slug) {
        const base = (acc.public_slug || acc.slug) as string;
        doc.bride_slug = await ensureUniqueDualSlug(supabaseAdmin, `bride-${base}`, acc.id);
        doc.groom_slug = await ensureUniqueDualSlug(supabaseAdmin, `groom-${base}`, acc.id);
        updates.builder_document = doc;
      }
    }

    const { error } = await supabaseAdmin
      .from("invitation_accounts")
      .update(updates as any)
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
  .validator((d: unknown) => CheckSlugInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;
    const slug = cleanSlug(data.slug);

    const v = validateSlug(slug);
    if (!v.ok) return { available: false, slug, error: v.error, suggestions: [] };

    let existing = null;
    let queryField = "public_slug";
    try {
      const { data: res, error } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, user_id")
        .or(
          `public_slug.eq.${slug},slug.eq.${slug},builder_document->>bride_slug.eq.${slug},builder_document->>groom_slug.eq.${slug}`,
        )
        .maybeSingle();
      if (!error) {
        existing = res;
      } else {
        throw error;
      }
    } catch {
      // Fall back to legacy slug field if column doesn't exist
      queryField = "slug";
      const { data: res } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, user_id")
        .eq("slug", slug)
        .maybeSingle();
      existing = res;
    }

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

      let takenSet = new Set<string>();
      if (queryField === "public_slug") {
        try {
          const { data: taken } = await supabaseAdmin
            .from("invitation_accounts")
            .select("public_slug")
            .in("public_slug", candidates);
          takenSet = new Set((taken || []).map((r: any) => r.public_slug));
        } catch {
          // Ignore
        }
      } else {
        try {
          const { data: taken } = await supabaseAdmin
            .from("invitation_accounts")
            .select("slug")
            .in("slug", candidates);
          takenSet = new Set((taken || []).map((r: any) => r.slug));
        } catch {
          // Ignore
        }
      }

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
  .validator((d: unknown) => UpdateSlugInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const slug = cleanSlug(data.publicSlug);
    const v = validateSlug(slug);
    if (!v.ok) throw new Error(v.error);

    // Check uniqueness (defensive query)
    let existing = null;
    let queryField = "public_slug";
    try {
      const { data: res, error } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, user_id")
        .eq("public_slug", slug)
        .maybeSingle();
      if (!error) {
        existing = res;
      } else {
        throw error;
      }
    } catch {
      queryField = "slug";
      const { data: res } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, user_id")
        .eq("slug", slug)
        .maybeSingle();
      existing = res;
    }

    if (existing && existing.user_id !== userId) {
      throw new Error("This URL slug is already taken by another couple.");
    }

    let saveError = null;
    if (queryField === "public_slug") {
      try {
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
      } catch (e) {
        saveError = e;
      }
    }

    // Fall back to legacy slug field if save failed or column does not exist
    if (queryField === "slug" || saveError) {
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update({
          slug: slug,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
      if (error) throw error;
    }

    return { ok: true, slug };
  });

/* ============================================================
   PUBLIC INVITATION LOOKUP (unauthenticated)
   ============================================================ */

// The handler interpolates this value into a raw PostgREST .or() filter string.
// Constrain it to the same charset cleanSlug() produces, so a slug can never
// carry filter metacharacters (, . ( ) :) that would rewrite the predicate.
const GetPublicInput = z.object({
  slug: z
    .string()
    .min(1)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Invalid slug"),
});

export const getPublicInvitation = createServerFn({ method: "GET" })
  .validator((d: unknown) => GetPublicInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Try public_slug and JSON paths first (defensively), then fall back to legacy slug field
    let result = { data: null, error: null };
    try {
      const res = await supabaseAdmin
        .from("invitation_accounts")
        .select("*")
        .or(
          `public_slug.eq.${data.slug},slug.eq.${data.slug},builder_document->>bride_slug.eq.${data.slug},builder_document->>groom_slug.eq.${data.slug}`,
        )
        .maybeSingle();
      result = res as any;
    } catch {
      // Ignore
    }

    if (!result.data) {
      result = (await supabaseAdmin
        .from("invitation_accounts")
        .select("*")
        .eq("slug", data.slug)
        .maybeSingle()) as any;
    }

    if (result.error) throw result.error;
    return result.data ?? null;
  });

const SelectTemplateInput = z.object({
  templateId: z.string().min(1),
});

export const selectInvitationTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SelectTemplateInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // Check if account exists
    const { data: acc, error: fetchErr } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", userId)
      .single();

    if (fetchErr || !acc) {
      throw new Error("No invitation account found.");
    }

    // Try updating template_id (defensively)
    try {
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update({
          template_id: data.templateId,
          updated_at: new Date().toISOString(),
        } as any)
        .eq("id", acc.id);
      if (error) throw error;
    } catch {
      // Fallback if schema doesn't have the template_id column yet
      console.log("Database schema template_id column not found, styling active in-memory");
    }

    return { ok: true, templateId: data.templateId };
  });

export const getBuilderDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => {
    if (typeof d === "string") return d;
    if (d && typeof d === "object") {
      if ("data" in (d as any) && typeof (d as any).data === "string") return (d as any).data;
      if ("targetUserId" in (d as any) && typeof (d as any).targetUserId === "string")
        return (d as any).targetUserId;
    }
    return undefined;
  })
  .handler(async ({ data: targetUserId, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createDocumentForAccount } = await import("@/lib/builder-types");
    const uid = targetUserId || context.userId;

    let acc: any = null;
    let prof: any = null;

    try {
      const { data: byInviteId } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, user_id, bride_name, groom_name, event_date, venue_address, builder_document")
        .eq("id", uid)
        .maybeSingle();

      if (byInviteId) {
        acc = byInviteId;
        const { data: profRes } = await supabaseAdmin
          .from("profiles")
          .select("full_name, email")
          .eq("id", byInviteId.user_id)
          .maybeSingle();
        prof = profRes;
      } else {
        const { data: byUserId } = await supabaseAdmin
          .from("invitation_accounts")
          .select(
            "id, user_id, bride_name, groom_name, event_date, venue_address, builder_document",
          )
          .eq("user_id", uid)
          .maybeSingle();
        acc = byUserId;
        const { data: profRes } = await supabaseAdmin
          .from("profiles")
          .select("full_name, email")
          .eq("id", uid)
          .maybeSingle();
        prof = profRes;
      }
    } catch (e) {
      console.error("Error in getBuilderDocument lookup:", e);
    }

    // supabaseAdmin bypasses RLS, so the caller-supplied id must be checked here.
    // Without this, any authenticated user could read another couple's site
    // document by passing their invitation account id.
    if (acc && acc.user_id !== context.userId) {
      throw new Error("Forbidden — this invitation account belongs to another user");
    }

    if (acc?.builder_document) {
      const doc = JSON.parse(JSON.stringify(acc.builder_document));
      if (doc && doc.sections) {
        doc.sections = doc.sections.map((sec: any) => {
          if (sec.type === "HERO") {
            const nameA = String(sec.data?.nameA || "").trim();
            const nameB = String(sec.data?.nameB || "").trim();
            const dateLabel = String(sec.data?.dateLabel || "").trim();
            const venueLine = String(sec.data?.venueLine || "").trim();

            if (!nameA || nameA === "Bride" || nameA === "Bride Name") {
              if (sec.data) sec.data.nameA = acc.bride_name || "Bride";
            }
            if (!nameB || nameB === "Groom" || nameB === "Groom Name") {
              if (sec.data) sec.data.nameB = acc.groom_name || "Groom";
            }
            if (
              !dateLabel ||
              dateLabel === "Select Wedding Date" ||
              dateLabel === "Friday, November 20, 2026"
            ) {
              const formattedDate = acc.event_date
                ? new Date(acc.event_date).toLocaleDateString(undefined, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })
                : "Select Wedding Date";
              if (sec.data) sec.data.dateLabel = formattedDate;
            }
            if (
              !venueLine ||
              venueLine === "Enter Venue" ||
              venueLine === "The Leela Palace, Bengaluru"
            ) {
              if (sec.data) sec.data.venueLine = acc.venue_address || "The Leela Palace, Bengaluru";
            }
          }
          if (sec.type === "COUPLE") {
            const people = sec.data?.people || [];
            if (people[0] && (people[0].name === "Bride" || !people[0].name)) {
              people[0].name = acc.bride_name || "Bride";
            }
            if (people[1] && (people[1].name === "Groom" || !people[1].name)) {
              people[1].name = acc.groom_name || "Groom";
            }
          }
          return sec;
        });
      }
      return doc as any;
    }

    const brideName =
      acc?.bride_name ||
      prof?.full_name?.split("&")[0]?.trim() ||
      prof?.full_name?.split(" ")[0] ||
      "Bride";
    const groomName = acc?.groom_name || prof?.full_name?.split("&")[1]?.trim() || "Groom";

    return createDocumentForAccount({
      bride_name: brideName,
      groom_name: groomName,
      event_date: acc?.event_date || "2026-11-20",
      venue_address: acc?.venue_address || "The Leela Palace, Bengaluru",
    });
  });

const UpdateBuilderDocumentInput = z.object({
  doc: z.any(),
  invitationId: z.string().optional(),
});

export const updateBuilderDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => UpdateBuilderDocumentInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const heroSec = data.doc?.sections?.find((s: any) => s.type === "HERO");
    const countSec = data.doc?.sections?.find((s: any) => s.type === "COUNTDOWN");

    const updatePayload: any = {
      builder_document: data.doc,
      updated_at: new Date().toISOString(),
    };

    if (heroSec?.data?.nameA) updatePayload.bride_name = String(heroSec.data.nameA).trim();
    if (heroSec?.data?.nameB) updatePayload.groom_name = String(heroSec.data.nameB).trim();
    if (heroSec?.data?.venueLine)
      updatePayload.venue_address = String(heroSec.data.venueLine).trim();

    if (countSec?.data?.target) {
      updatePayload.event_date = String(countSec.data.target).trim();
    } else if (heroSec?.data?.dateLabel) {
      const rawDateStr = String(heroSec.data.dateLabel).trim();
      const parsedDate = new Date(rawDateStr);
      if (!isNaN(parsedDate.getTime())) {
        updatePayload.event_date = parsedDate.toISOString().slice(0, 10);
      }
    }

    let updated = false;

    if (data.invitationId) {
      // Scope by owner as well as id. supabaseAdmin bypasses RLS, so without the
      // user_id filter any authenticated caller could overwrite another couple's
      // site by passing their invitationId. Mirrors the "Users can manage their
      // own invitation accounts" policy (auth.uid() = user_id).
      const { data: rows, error } = await supabaseAdmin
        .from("invitation_accounts")
        .update(updatePayload)
        .eq("id", data.invitationId)
        .eq("user_id", userId)
        .select("id");
      if (!error && rows && rows.length > 0) updated = true;
    }

    if (!updated) {
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update(updatePayload)
        .eq("user_id", userId);
      if (error) {
        console.error("updateBuilderDocument failed for user_id:", error.message);
      }
    }

    try {
      await supabaseAdmin
        .from("wedding_invites")
        .update({
          couple_a: updatePayload.bride_name,
          couple_b: updatePayload.groom_name,
        })
        .eq("owner_id", userId);
    } catch {
      /* ignore */
    }

    return { ok: true };
  });

/* ───────────────────────────────────────────────────────────── Wedding Guests & RSVPs */

export const getInvitationGuests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: acc } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (!acc) return [];

    const { data: guests, error } = await supabaseAdmin
      .from("wedding_guests")
      .select("*")
      .eq("invitation_account_id", acc.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.warn(
        "wedding_guests table query failed (likely table not migrated yet):",
        error.message,
      );
      return [];
    }
    return guests || [];
  });

export const addInvitationGuest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        name: z.string(),
        email: z.string().optional(),
        side: z.enum(["Bride", "Groom", "Both"]),
        rsvpStatus: z.enum(["Pending", "Going", "Not Going", "Maybe"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: acc } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (!acc) throw new Error("No invitation account found");

    const { data: newGuest, error } = await supabaseAdmin
      .from("wedding_guests")
      .insert({
        invitation_account_id: acc.id,
        name: data.name,
        email: data.email || null,
        side: data.side,
        rsvp_status: data.rsvpStatus,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return newGuest;
  });

export const deleteInvitationGuest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: acc } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (!acc) throw new Error("No invitation account found");

    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "delete this guest");

    const { error } = await supabaseAdmin
      .from("wedding_guests")
      .delete()
      .eq("id", data.id)
      .eq("invitation_account_id", acc.id);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const getWeddingGuestForRsvp = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ guestId: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: guest, error } = await supabaseAdmin
      .from("wedding_guests")
      .select("name, rsvp_status, food_preference, notes")
      .eq("id", data.guestId)
      .maybeSingle();
    if (error) {
      console.warn("getWeddingGuestForRsvp table query failed:", error.message);
      return null;
    }
    return guest;
  });

export const submitWeddingRsvp = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        slug: z.string(),
        guestId: z.string().optional(),
        name: z.string().optional(),
        status: z.enum(["ACCEPTED", "DECLINED", "MAYBE"]),
        foodPreference: z.string().optional(),
        notes: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: acc } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("slug", data.slug)
      .maybeSingle();

    if (!acc) throw new Error("Wedding website not found");

    const mappedStatus =
      data.status === "ACCEPTED" ? "Going" : data.status === "DECLINED" ? "Not Going" : "Maybe";

    if (data.guestId) {
      const { error } = await supabaseAdmin
        .from("wedding_guests")
        .update({
          rsvp_status: mappedStatus,
          food_preference: data.foodPreference || null,
          notes: data.notes || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", data.guestId)
        .eq("invitation_account_id", acc.id);

      if (error) throw new Error(error.message);
    } else {
      const nameVal = data.name?.trim() || "Anonymous Guest";
      const { error } = await supabaseAdmin.from("wedding_guests").insert({
        invitation_account_id: acc.id,
        name: nameVal,
        rsvp_status: mappedStatus,
        food_preference: data.foodPreference || null,
        notes: data.notes || null,
      });

      if (error) throw new Error(error.message);
    }

    return { success: true };
  });
