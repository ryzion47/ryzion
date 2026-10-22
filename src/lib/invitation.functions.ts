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

/** What a customer sees when the payment gateway can't start a payment. */
const PAYMENT_UNAVAILABLE =
  "We couldn't start the payment just now. Please try again in a few minutes — you haven't been charged.";

export const createInvitationOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CreateOrderInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: acc, error: accErr } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id, template_id, builder_document")
      .eq("user_id", userId)
      .single();

    if (accErr || !acc) {
      throw new Error("No invitation account found. Please onboard first.");
    }

    // Customers can build with Premium designs before paying (they chose Pro), and pay when they
    // publish. So the cheaper plan can't be bought for a site that is on a Premium design —
    // otherwise Pro's designs could be published for the Invitation price.
    if (data.plan === "STANDARD") {
      const { usesPremiumDesign } = await import("@/lib/builder-types");
      const { fetchTemplateCatalog } = await import("./invitation-templates.server");
      const catalog = await fetchTemplateCatalog(supabaseAdmin, { includeDrafts: true });
      if (usesPremiumDesign(acc, catalog)) {
        throw new Error(
          "Your website uses a Premium design, which comes with Invitation Pro. Choose Invitation Pro, or switch to a Standard design first.",
        );
      }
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
        // The details stay in the server log. Customers used to see Razorpay's raw JSON
        // ({"error":{"description":"Authentication failed",…}}).
        const errText = await response.text();
        console.warn("[razorpay] Failed to create Razorpay server order:", errText);
        throw new Error(PAYMENT_UNAVAILABLE);
      }
    } catch (err: any) {
      console.error("[razorpay] Error calling Razorpay API:", err.message);
      throw new Error(PAYMENT_UNAVAILABLE);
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
      .select("*, invitation_accounts(user_id, status)")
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

    // Update account. Customers pay at publish, so paying publishes website 1 — exactly what the
    // Razorpay webhook already does. This used to set only payment_status, so if the separate
    // publish call that follows failed, the site was live for guests (a paid site is live) while
    // the dashboard said "Not published".
    const joined = (order as unknown as { invitation_accounts?: { status?: string | null } | null })
      .invitation_accounts;
    const alreadyPublished = joined?.status === "published";
    const { error: accErr } = await supabaseAdmin
      .from("invitation_accounts")
      .update({
        payment_status: "paid",
        selected_plan: order.plan,
        ...(alreadyPublished
          ? {}
          : {
              status: "published",
              slug_status: "published",
              published_at: new Date().toISOString(),
            }),
      })
      .eq("id", order.invitation_account_id);

    if (accErr) throw accErr;

    return { ok: true };
  });

/* ============================================================
   INVITATION PRO — SECOND WEBSITE
   ============================================================
   Invitation includes one website; Invitation Pro includes two. They are fully independent:
   each has its own URL, template and content. Website 1 lives in the original columns
   (public_slug, template_id, builder_document); website 2 in the secondary_* columns added by
   migration 20261019120000. Nothing here is wedding-specific — Pro is also bought for birthdays,
   anniversaries and other events — so sites are numbered, never labelled bride/groom. */

export type InvitationSite = 1 | 2;
const SiteSchema = z.union([z.literal(1), z.literal(2)]).default(1);

/** Only a paid Invitation Pro account may run a second website. */
function canHaveSecondSite(acc: { selected_plan?: string | null; payment_status?: string | null }) {
  return acc?.selected_plan === "PREMIUM" && acc?.payment_status === "paid";
}

/** The secondary_* columns are missing — the migration has not been applied to this database. */
function isMissingSecondaryColumn(err: any): boolean {
  const msg = String(err?.message ?? err ?? "");
  return /secondary_/.test(msg) && /(column|does not exist|schema cache)/i.test(msg);
}

const SECOND_SITE_UNAVAILABLE =
  "The second website isn't available yet — the Invitation Pro database update hasn't been applied. Please try again shortly.";

/**
 * Who holds `slug`, from the point of view of `ownerId`'s website `site`. A URL identifies exactly
 * one site, so it is taken when any other account uses it as either website, and also when the
 * owner's OTHER website already uses it. `slug` must already be cleanSlug()-ed: it is interpolated
 * into a PostgREST filter, and cleanSlug guarantees it carries no filter metacharacters.
 */
export async function slugOwnership(
  admin: any,
  slug: string,
  ownerId: string,
  site: InvitationSite,
): Promise<"free" | "taken" | "own-other-site"> {
  let rows: any[] = [];
  const withSecondary = await admin
    .from("invitation_accounts")
    .select("user_id, public_slug, slug, secondary_slug")
    .or(`public_slug.eq.${slug},slug.eq.${slug},secondary_slug.eq.${slug}`)
    .limit(5);
  if (withSecondary.error) {
    // Migration not applied yet: no account can have a second site, so primary URLs are all.
    const legacy = await admin
      .from("invitation_accounts")
      .select("user_id, public_slug, slug")
      .or(`public_slug.eq.${slug},slug.eq.${slug}`)
      .limit(5);
    rows = legacy.data ?? [];
  } else {
    rows = withSecondary.data ?? [];
  }

  for (const r of rows) {
    if (r.user_id !== ownerId) return "taken";
    const ownFirst = r.public_slug === slug || r.slug === slug;
    const ownSecond = r.secondary_slug === slug;
    if (site === 1 && ownSecond) return "own-other-site";
    if (site === 2 && ownFirst) return "own-other-site";
  }
  return "free";
}

/** Maps a write error from the secondary_* columns to something a person can act on. */
function secondSiteWriteError(error: any): Error {
  if (isMissingSecondaryColumn(error)) return new Error(SECOND_SITE_UNAVAILABLE);
  if (error?.code === "23505") return new Error("This URL is already taken.");
  return error instanceof Error ? error : new Error(String(error?.message ?? error));
}

const CreateSecondSiteInput = z.object({
  slug: z.string().min(1).max(60),
  templateId: z.string().min(1),
  websiteName: z.string().max(120).optional(),
});

/**
 * Creates Invitation Pro's second website: claims its URL, applies the chosen template and seeds
 * it with the account's names, date and venue so it doesn't start blank. From then on it is edited
 * independently of the first website (builder ?site=2).
 */
export const createSecondaryWebsite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CreateSecondSiteInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { data: acc } = await supabaseAdmin
      .from("invitation_accounts")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (!acc) throw new Error("No invitation account found.");
    if (!canHaveSecondSite(acc)) {
      throw new Error("A second website is included with Invitation Pro.");
    }
    if ((acc as any).secondary_slug) {
      throw new Error("Your second website already exists — edit it from the builder.");
    }

    const slug = cleanSlug(data.slug);
    const v = validateSlug(slug);
    if (!v.ok) throw new Error(v.error);
    const owner = await slugOwnership(supabaseAdmin, slug, userId, 2);
    if (owner === "own-other-site") {
      throw new Error("Your first website already uses this URL. Pick a different one.");
    }
    if (owner === "taken") throw new Error("This URL is already taken.");

    const { createDocumentForAccount, applyTemplateToDocument } =
      await import("@/lib/builder-types");
    const { fetchTemplateCatalog } = await import("./invitation-templates.server");
    const tpl = (await fetchTemplateCatalog(supabaseAdmin)).find((t) => t.id === data.templateId);
    if (!tpl) throw new Error("That template doesn't exist.");
    const doc = applyTemplateToDocument(createDocumentForAccount(acc), tpl, acc);

    const { error } = await supabaseAdmin
      .from("invitation_accounts")
      .update({
        secondary_slug: slug,
        secondary_template_id: tpl.id,
        secondary_builder_document: doc,
        secondary_website_name: data.websiteName?.trim() || null,
        updated_at: new Date().toISOString(),
      } as any)
      .eq("id", acc.id);
    if (error) throw secondSiteWriteError(error);
    return { ok: true, slug };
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

    const now = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("invitation_accounts")
      .update({ status: "published", slug_status: "published", published_at: now } as any)
      .eq("id", acc.id);
    if (error) throw error;

    // Invitation Pro: the second website goes live together with the first, once it has been set
    // up. A separate write so a database without the secondary_* columns still publishes site 1.
    const a = acc as any;
    let secondPublished = false;
    if (canHaveSecondSite(acc) && a.secondary_slug && a.secondary_builder_document) {
      const { error: secErr } = await supabaseAdmin
        .from("invitation_accounts")
        .update({ secondary_published_at: now } as any)
        .eq("id", acc.id);
      if (secErr && !isMissingSecondaryColumn(secErr)) throw secErr;
      secondPublished = !secErr;
    }
    return { ok: true, secondPublished };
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

const CheckSlugInput = z.object({ slug: z.string().min(1), site: SiteSchema });

export const checkSlugAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CheckSlugInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;
    const slug = cleanSlug(data.slug);

    const v = validateSlug(slug);
    if (!v.ok) return { available: false, slug, error: v.error, suggestions: [] };

    const owner = await slugOwnership(supabaseAdmin, slug, userId, data.site);
    if (owner === "free") return { available: true, slug, error: null, suggestions: [] };

    // Event-neutral suggestions — invitations are also bought for birthdays, anniversaries, etc.
    const year = new Date().getFullYear();
    const candidates = [
      `${slug}-${year}`,
      `${slug}-2`,
      `${slug}-celebration`,
      `${slug}-${year + 1}`,
      `${slug}-3`,
    ]
      .map(cleanSlug)
      .filter((s) => validateSlug(s).ok);
    const suggestions: string[] = [];
    for (const c of candidates) {
      if (suggestions.length >= 3) break;
      if ((await slugOwnership(supabaseAdmin, c, userId, data.site)) === "free")
        suggestions.push(c);
    }

    return {
      available: false,
      slug,
      error:
        owner === "own-other-site"
          ? "Your other website already uses this URL."
          : "This URL is already taken.",
      suggestions,
    };
  });

const UpdateSlugInput = z.object({
  websiteName: z.string().min(1),
  publicSlug: z.string().min(3).max(50),
  site: SiteSchema,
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

    const owner = await slugOwnership(supabaseAdmin, slug, userId, data.site);
    if (owner === "own-other-site") throw new Error("Your other website already uses this URL.");
    if (owner === "taken") throw new Error("This URL is already taken.");

    // Website 2 (Invitation Pro) keeps its own URL and name in the secondary_* columns.
    if (data.site === 2) {
      const { data: acc } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, selected_plan, payment_status")
        .eq("user_id", userId)
        .maybeSingle();
      if (!acc || !canHaveSecondSite(acc)) {
        throw new Error("A second website is included with Invitation Pro.");
      }
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update({
          secondary_slug: slug,
          secondary_website_name: data.websiteName.trim(),
          updated_at: new Date().toISOString(),
        } as any)
        .eq("id", acc.id);
      if (error) throw secondSiteWriteError(error);
      return { ok: true, slug };
    }

    // Website 1: public_slug, falling back to the legacy slug column on very old schemas.
    const { error: saveError } = await supabaseAdmin
      .from("invitation_accounts")
      .update({
        website_name: data.websiteName.trim(),
        public_slug: slug,
        slug_reserved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any)
      .eq("user_id", userId);

    // A unique violation is a real conflict (another site claimed it a moment ago) — report it
    // rather than silently writing the legacy column instead.
    if (saveError?.code === "23505") throw new Error("This URL is already taken.");

    if (saveError) {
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

/**
 * Columns a stranger may see. This endpoint is unauthenticated, so it must never return the
 * whole row: `select("*")` used to hand every visitor the couple's initial_password, user_id and
 * organization_id along with the page content.
 */
const PUBLIC_COLUMNS =
  "bride_name, groom_name, event_date, slug, public_slug, status, payment_status, selected_plan, website_name, published_at, story, venue_address, template_id, builder_document";
const PUBLIC_SECONDARY_COLUMNS =
  "secondary_slug, secondary_website_name, secondary_template_id, secondary_builder_document, secondary_published_at";

/** One public website, whichever of the account's sites the URL named. */
export type PublicInvitationSite = {
  site: InvitationSite;
  slug: string;
  websiteName: string | null;
  /** Whether guests may see it. */
  live: boolean;
  bride_name: string;
  groom_name: string;
  event_date: string;
  venue_address: string | null;
  story: string | null;
  template_id: string | null;
  builder_document: any;
};

/**
 * Finds the account whose website 1 or website 2 is `slug`. `slug` must already match
 * /^[a-z0-9-]+$/ because it is interpolated into a PostgREST filter.
 */
async function findAccountBySlug(
  admin: any,
  slug: string,
  columns: string,
): Promise<{ row: any; site: InvitationSite } | null> {
  const withSecondary = await admin
    .from("invitation_accounts")
    .select(`${columns}, ${PUBLIC_SECONDARY_COLUMNS}`)
    .or(`public_slug.eq.${slug},slug.eq.${slug},secondary_slug.eq.${slug}`)
    .limit(1);

  let row: any = null;
  if (!withSecondary.error) {
    row = withSecondary.data?.[0] ?? null;
  } else {
    const legacy = await admin
      .from("invitation_accounts")
      .select(columns)
      .or(`public_slug.eq.${slug},slug.eq.${slug}`)
      .limit(1);
    if (legacy.error) throw legacy.error;
    row = legacy.data?.[0] ?? null;
  }
  if (!row) return null;

  const isFirst = row.public_slug === slug || row.slug === slug;
  return { row, site: !isFirst && row.secondary_slug === slug ? 2 : 1 };
}

export const getPublicInvitation = createServerFn({ method: "GET" })
  .validator((d: unknown) => GetPublicInput.parse(d))
  .handler(async ({ data }): Promise<PublicInvitationSite | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const found = await findAccountBySlug(supabaseAdmin, data.slug, PUBLIC_COLUMNS);
    if (!found) return null;
    const { row, site } = found;

    // Website 2 exists only for Invitation Pro, and only once it has been created.
    if (site === 2 && (row.selected_plan !== "PREMIUM" || !row.secondary_builder_document)) {
      return null;
    }

    const { isInvitationLive } = await import("@/lib/builder-types");
    const live =
      site === 2
        ? Boolean(row.secondary_published_at) && row.payment_status === "paid"
        : isInvitationLive(row);

    // A site that isn't live returns nothing but the fact that it exists. This endpoint is public
    // and slugs are first names, so it used to hand the whole draft (names, date, venue, story,
    // photos) to anyone who guessed one, while the page itself only said "Coming soon".
    if (!live) {
      return {
        site,
        slug: data.slug,
        websiteName: null,
        live: false,
        bride_name: "",
        groom_name: "",
        event_date: "",
        venue_address: null,
        story: null,
        template_id: null,
        builder_document: null,
      };
    }

    // Hidden sections never render for guests, so they aren't sent (they can hold unfinished
    // drafts). If every section is hidden, the document goes as is and the page falls back as before.
    const visibleOnly = <T>(doc: T): T => {
      const sections = (doc as { sections?: unknown } | null)?.sections;
      if (!Array.isArray(sections)) return doc;
      const shown = sections.filter(
        (sec) => (sec as { isVisible?: boolean } | null)?.isVisible !== false,
      );
      return shown.length ? ({ ...(doc as object), sections: shown } as T) : doc;
    };

    const shared = {
      slug: data.slug,
      bride_name: row.bride_name,
      groom_name: row.groom_name,
      event_date: row.event_date,
      venue_address: row.venue_address ?? null,
      story: row.story ?? null,
    };

    if (site === 2) {
      return {
        ...shared,
        site: 2,
        websiteName: row.secondary_website_name ?? null,
        live: true,
        template_id: row.secondary_template_id ?? null,
        builder_document: visibleOnly(row.secondary_builder_document),
      };
    }

    return {
      ...shared,
      site: 1,
      websiteName: row.website_name ?? null,
      live: true,
      template_id: row.template_id ?? null,
      builder_document: visibleOnly(row.builder_document),
    };
  });

const SelectTemplateInput = z.object({
  templateId: z.string().min(1),
  site: SiteSchema,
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
      .select("*")
      .eq("user_id", userId)
      .single();

    if (fetchErr || !acc) {
      throw new Error("No invitation account found.");
    }

    // Only real, published designs. This used to accept any id (an unknown one was stored as is)
    // and unpublished drafts. A draft is still accepted when it is already this site's design, so
    // a template unpublished after the customer chose it doesn't lock them out of saving.
    const { canUseTemplate, canUsePremiumDesigns, WEBSITE_TEMPLATES } =
      await import("@/lib/builder-types");
    const { fetchCustomTemplateRows } = await import("./invitation-templates.server");
    const { rowToTemplateDef } = await import("./template-format");
    const row = WEBSITE_TEMPLATES.some((t) => t.id === data.templateId)
      ? undefined
      : (await fetchCustomTemplateRows(supabaseAdmin, { includeDrafts: true })).find(
          (r) => r.id === data.templateId,
        );
    const tpl =
      WEBSITE_TEMPLATES.find((t) => t.id === data.templateId) ??
      (row ? rowToTemplateDef(row) : undefined);
    const a = acc as { template_id?: string | null; secondary_template_id?: string | null };
    const currentId = data.site === 2 ? a.secondary_template_id : a.template_id;
    if (!tpl) throw new Error("That design isn't available.");
    if (row && row.status !== "published" && currentId !== data.templateId) {
      throw new Error("That design isn't available yet.");
    }

    // Premium designs are an Invitation Pro feature. Checked here as well as in the UI so the
    // line holds for a request made outside the app.
    if (!canUseTemplate(tpl, canUsePremiumDesigns(acc))) {
      throw new Error("This is an Invitation Pro design. Upgrade to Invitation Pro to use it.");
    }

    if (data.site === 2) {
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update({
          secondary_template_id: data.templateId,
          updated_at: new Date().toISOString(),
        } as any)
        .eq("id", acc.id);
      if (error) throw secondSiteWriteError(error);
      return { ok: true, templateId: data.templateId };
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
  .validator((d: unknown): { targetUserId?: string; site: InvitationSite } => {
    // Accepts the original bare-id form as well as { targetUserId, site }.
    const out: { targetUserId?: string; site: InvitationSite } = { site: 1 };
    if (typeof d === "string") {
      out.targetUserId = d;
    } else if (d && typeof d === "object") {
      const o = d as any;
      if (typeof o.data === "string") out.targetUserId = o.data;
      if (typeof o.targetUserId === "string") out.targetUserId = o.targetUserId;
      if (o.site === 2) out.site = 2;
    }
    return out;
  })
  .handler(async ({ data: input, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createDocumentForAccount } = await import("@/lib/builder-types");

    // Website 2 is always the caller's own and has its own document. It is never healed from
    // the account's names: it is a separate site and may say something different.
    if (input.site === 2) {
      const { data: acc, error } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, secondary_builder_document")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (error) throw secondSiteWriteError(error);
      if (!acc) throw new Error("No invitation account found.");
      if (!(acc as any).secondary_builder_document) {
        throw new Error("Your second website hasn't been created yet.");
      }
      return JSON.parse(JSON.stringify((acc as any).secondary_builder_document));
    }

    const targetUserId = input.targetUserId;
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

    // Returned exactly as saved. This used to "heal" it here too, refilling any EMPTY hero/couple
    // field from the account (or a literal "Bride"/"Groom"/"Enter Venue") — so a field the
    // customer deliberately cleared came back every time they reopened the builder. The one
    // remaining heal is syncDocumentWithAccount on the client, which only replaces known
    // placeholder text and leaves cleared fields alone.
    if (acc?.builder_document) {
      return JSON.parse(JSON.stringify(acc.builder_document)) as any;
    }

    const brideName =
      acc?.bride_name ||
      prof?.full_name?.split("&")[0]?.trim() ||
      prof?.full_name?.split(" ")[0] ||
      "Bride";
    const groomName = acc?.groom_name || prof?.full_name?.split("&")[1]?.trim() || "Groom";

    // No invented date or venue: createDocumentForAccount fills prompts ("Select Date",
    // "Enter Venue") for anything missing, and those never reach the published page.
    return createDocumentForAccount({
      bride_name: brideName,
      groom_name: groomName,
      event_date: acc?.event_date || undefined,
      venue_address: acc?.venue_address || undefined,
    });
  });

/**
 * The shape a saved website document must have. This used to be `z.any()`, so a request could store
 * anything — including thousands of sections. Deliberately structural and lenient (unknown keys
 * pass through untouched, older documents without a `style` still save): it rejects what the
 * builder could never produce, not documents customers already have.
 */
const SavedSection = z
  .object({
    id: z.string().min(1).max(100),
    type: z.string().min(1).max(40),
    isVisible: z.boolean().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    style: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();
const SavedDocument = z
  .object({
    theme: z.record(z.string(), z.unknown()),
    sections: z.array(SavedSection).max(60, "A website can have at most 60 sections."),
    settings: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

const UpdateBuilderDocumentInput = z.object({
  doc: SavedDocument,
  invitationId: z.string().optional(),
  site: SiteSchema,
});

export const updateBuilderDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => {
    const parsed = UpdateBuilderDocumentInput.safeParse(d);
    if (parsed.success) return parsed.data;
    // The builder shows this message; a raw validation dump would mean nothing to a customer.
    const tooMany = parsed.error.issues.some((i) => i.message.includes("at most 60 sections"));
    throw new Error(
      tooMany
        ? "A website can have at most 60 sections. Remove a few and it will save."
        : "This website couldn't be saved because its content is in an unexpected format.",
    );
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // Website 2 saves only its own document. It deliberately does not write the account's
    // names/date/venue columns: those belong to website 1 and the two sites are independent.
    if (data.site === 2) {
      const { data: acc } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id, selected_plan, payment_status")
        .eq("user_id", userId)
        .maybeSingle();
      if (!acc || !canHaveSecondSite(acc)) {
        throw new Error("A second website is included with Invitation Pro.");
      }
      const { error } = await supabaseAdmin
        .from("invitation_accounts")
        .update({
          secondary_builder_document: data.doc,
          updated_at: new Date().toISOString(),
        } as any)
        .eq("id", acc.id)
        .eq("user_id", userId);
      if (error) throw secondSiteWriteError(error);
      return { ok: true };
    }

    const heroSec = data.doc?.sections?.find((s: any) => s.type === "HERO");
    const countSec = data.doc?.sections?.find((s: any) => s.type === "COUNTDOWN");

    const updatePayload: any = {
      builder_document: data.doc,
      updated_at: new Date().toISOString(),
    };

    // Keep the account's name/venue columns an exact mirror of the hero — including when a field
    // is cleared. They used to be written only when non-empty, so a cleared field kept its old
    // value here and the load-time sync put it straight back on reopen. Placeholder prompts
    // ("Bride", "Enter Venue") are stored as empty, never as if they were real data.
    if (heroSec?.data) {
      const { isPlaceholderValue } = await import("./publish-document");
      const { isNamePrompt } = await import("./builder-types");
      const realText = (v: unknown) => {
        const t = typeof v === "string" ? v.trim() : "";
        return !t || isPlaceholderValue(t) ? "" : t;
      };
      // Any event's name prompt ("Groom-to-be", "Birthday Person Name") is stored as empty.
      const realName = (v: unknown) => (isNamePrompt(v) ? "" : realText(v));
      updatePayload.bride_name = realName(heroSec.data.nameA);
      updatePayload.groom_name = realName(heroSec.data.nameB);
      updatePayload.venue_address = realText(heroSec.data.venueLine) || null;
    }

    // Mirror the date onto the account only when it reads as one clear calendar day. The raw
    // countdown text used to be written straight into the DATE column, so "20th December 2026"
    // made Postgres reject the whole update — and the builder still said "Saved". A date we
    // can't read with certainty is left out; the document itself is always saved.
    const { toIsoDate } = await import("./date-parse");
    const isoDate = toIsoDate(countSec?.data?.target) ?? toIsoDate(heroSec?.data?.dateLabel);
    if (isoDate) updatePayload.event_date = isoDate;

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
      if (error) {
        console.error("updateBuilderDocument failed for invitation id:", error.message);
        throw new Error("Couldn't save your changes. Please try again.");
      }
      if (rows && rows.length > 0) updated = true;
    }

    // Any failure here must reach the builder. This used to log and return { ok: true }, so the
    // builder showed "Saved" while every edit was being thrown away.
    if (!updated) {
      const { data: rows, error } = await supabaseAdmin
        .from("invitation_accounts")
        .update(updatePayload)
        .eq("user_id", userId)
        .select("id");
      if (error) {
        console.error("updateBuilderDocument failed for user_id:", error.message);
        throw new Error("Couldn't save your changes. Please try again.");
      }
      if (!rows || rows.length === 0) throw new Error("No invitation account found.");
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

/**
 * Signed PUT for a photo, video or song added in the invitation builder, straight to storage.
 *
 * The key is built here from the caller's own invitation account and never taken from the
 * request, so it can't be aimed anywhere else. The builder stores the permanent
 * `/api/public/invitation-media/<key>` link, not the signed URL (that expires in minutes).
 */
export const requestInvitationMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        contentType: z.string().max(100),
        size: z.number().int().positive(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const {
      INVITATION_MEDIA_PREFIX,
      INVITATION_MEDIA_TYPES,
      INVITATION_MEDIA_MAX_BYTES,
      invitationMediaKind,
      invitationMediaUrl,
    } = await import("./invitation-media");

    const kind = invitationMediaKind(data.contentType);
    if (!kind) throw new Error("Use a JPG, PNG, WebP or GIF photo, an MP4 video or an MP3 song.");
    const max = INVITATION_MEDIA_MAX_BYTES[kind];
    if (data.size > max) {
      throw new Error(`That file is too large. The limit is ${Math.round(max / 1024 / 1024)} MB.`);
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: acc } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!acc) throw new Error("No invitation account found.");

    const { randomBytes } = await import("node:crypto");
    const ext = INVITATION_MEDIA_TYPES[data.contentType];
    const key = `${INVITATION_MEDIA_PREFIX}${acc.id}/${Date.now()}-${randomBytes(8).toString("hex")}.${ext}`;

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signPut(key, data.contentType, 900);

    return { uploadUrl: signed.url, contentType: data.contentType, url: invitationMediaUrl(key) };
  });

/* ───────────────────────────────────────────────────────────── Wedding Guests & RSVPs */

export const getInvitationGuests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // One query: scope guests to the caller's account through the FK join
    // rather than looking the account up first.
    const { data: rows, error } = await supabaseAdmin
      .from("wedding_guests")
      .select("*, invitation_accounts!inner(user_id)")
      .eq("invitation_accounts.user_id", userId)
      .order("created_at", { ascending: false });
    const guests = rows?.map(({ invitation_accounts: _owner, ...guest }) => guest);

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
        // Constrained like GetPublicInput: it is interpolated into a PostgREST filter.
        slug: z
          .string()
          .min(1)
          .max(50)
          .regex(/^[a-z0-9-]+$/, "Invalid slug"),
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

    // Resolve by any of the account's URLs. This used to match the legacy `slug` column only, so
    // RSVPs failed on every site whose URL had been changed (public_slug) — and would have on
    // Invitation Pro's second website too. Both websites' replies land on the same guest list.
    const found = await findAccountBySlug(supabaseAdmin, data.slug, "id, public_slug, slug");
    const acc = found?.row as { id: string } | undefined;

    if (!acc) throw new Error("Invitation website not found");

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
      const guest = {
        invitation_account_id: acc.id,
        name: nameVal,
        rsvp_status: mappedStatus,
        food_preference: data.foodPreference || null,
        notes: data.notes || null,
      };
      // The guest never says which side they're from, so none is recorded. Leaving it out used to
      // store the column default, 'Bride', for every guest (meaningless for a birthday too).
      let { error } = await supabaseAdmin.from("wedding_guests").insert({ ...guest, side: null });
      // Until migration 20261022120000 makes `side` nullable, NOT NULL rejects that (23502).
      // 'Both' is the neutral answer the old schema allows; an RSVP must never fail over it.
      if (error?.code === "23502") {
        ({ error } = await supabaseAdmin.from("wedding_guests").insert({ ...guest, side: "Both" }));
      }

      if (error) throw new Error(error.message);
    }

    return { success: true };
  });
