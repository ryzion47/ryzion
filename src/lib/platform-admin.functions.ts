/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServerFn } from "@tanstack/react-start";
import {
  requireSupabaseAuth,
  requireSupabaseAuthAllowExpired,
} from "@/integrations/supabase/auth-middleware";

export type PaymentMethod =
  | "Razorpay"
  | "Stripe"
  | "Cash"
  | "UPI"
  | "PhonePe"
  | "Google Pay"
  | "Bank Transfer"
  | "Cheque"
  | "Corporate Invoice"
  | "Manual";

export type PurchaseItem =
  | "Publish Invitation"
  | "Premium Invitation"
  | "Client Portal"
  | "Extra Storage"
  | "AI Credits"
  | "WhatsApp Credits"
  | "SMS Credits"
  | "Extra Edit Packs";

export type SubscriptionPlan =
  "FREE" | "STANDARD" | "PREMIUM" | "CREATOR" | "STUDIO" | "GROWTH" | "ENTERPRISE";

export async function assertSuperAdmin(context: {
  supabase: any;
  userId: string;
  realUserId?: string;
}) {
  const checkUserId = context.realUserId || context.userId;
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: checkUserId,
    _role: "superadmin",
  });
  if (error || !data) {
    throw new Error("Forbidden — Platform Administration access required");
  }
}

/**
 * Non-throwing counterpart to assertSuperAdmin, for the route guard. Every data fn already
 * enforces access on its own (defence in depth stays), but the /app/admin route needs a way to
 * decide whether to even mount the console shell for the current user. Returns a plain boolean so
 * the client can redirect a non-admin away instead of painting the admin chrome and then failing
 * every request.
 */
// Allow-expired: this only asks "is the caller a superadmin?" (via their REAL role), so it must
// never be trial-gated. Otherwise a superadmin whose own/impersonated org has an expired trial is
// locked out of the very console they need to manage locked tenants — which is exactly how a stale
// impersonation session once bricked admin access.
export const adminCheckAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuthAllowExpired])
  .handler(async ({ context }) => {
    try {
      await assertSuperAdmin(context);
      return { allowed: true };
    } catch {
      return { allowed: false };
    }
  });

/* ───────────────────────────────────────────────────────────── 1. Dashboard Stats */

export const adminGetDashboardStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const startOfToday = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();

    const [
      { count: usersCount },
      { data: orgs },
      { count: publishedInvitesCount },
      { count: draftInvitesCount },
      { count: totalInvitesCount },
      { count: rsvpsCount },
      { count: failedJobsCount },
      { count: queuedJobsCount },
      { count: activeJobsCount },
      { data: allPurchases },
      { data: todayPurchases },
      { data: storageAssets },
      { data: recentAudits },
    ] = await Promise.all([
      admin.from("profiles").select("*", { count: "exact", head: true }),
      // Organizations are the tenant of record. The legacy `studios` table is no
      // longer written by onboarding, so counting it reported 0 for every real
      // workspace.
      admin.from("organizations").select("id, plan, settings"),
      admin
        .from("invitation_accounts")
        .select("*", { count: "exact", head: true })
        .eq("status", "published"),
      admin
        .from("invitation_accounts")
        .select("*", { count: "exact", head: true })
        .eq("status", "draft"),
      admin.from("invitation_accounts").select("*", { count: "exact", head: true }),
      // A guest row counts as an RSVP once they have actually answered.
      admin
        .from("wedding_guests")
        .select("*", { count: "exact", head: true })
        .neq("rsvp_status", "Pending"),
      admin
        .from("storage_pipeline_jobs")
        .select("*", { count: "exact", head: true })
        .eq("status", "failed"),
      admin
        .from("storage_pipeline_jobs")
        .select("*", { count: "exact", head: true })
        .eq("status", "queued"),
      admin
        .from("storage_pipeline_jobs")
        .select("*", { count: "exact", head: true })
        .eq("status", "processing"),
      admin.from("purchases").select("amount"),
      admin.from("purchases").select("amount").gte("created_at", startOfToday),
      // Per-org totals from the view, plus the few files with no organization, paged. One raw
      // select of storage_assets stops at PostgREST's 1,000-row cap, so the platform total
      // under-reported once there were more files than that (QA 31 Dec, ISSUE-106).
      (async () => {
        const { data: perOrg, error } = await admin
          .from("storage_usage_by_org")
          .select("bytes_total");
        if (error) throw new Error(`Failed to total storage: ${error.message}`);
        let bytes = (perOrg || []).reduce(
          (acc: number, r: any) => acc + (Number(r.bytes_total) || 0),
          0,
        );
        const PAGE = 1000;
        for (let from = 0; from < 200_000; from += PAGE) {
          const { data: page, error: pageErr } = await admin
            .from("storage_assets")
            .select("bytes")
            .is("organization_id", null)
            .order("id", { ascending: true })
            .range(from, from + PAGE - 1);
          if (pageErr) throw new Error(`Failed to total storage: ${pageErr.message}`);
          bytes += (page || []).reduce((acc: number, a: any) => acc + (Number(a.bytes) || 0), 0);
          if (!page || page.length < PAGE) break;
        }
        return { data: bytes };
      })(),
      admin.from("audit_events").select("*").order("created_at", { ascending: false }).limit(10),
    ]);

    const organizations = orgs || [];

    // Tenants of record. Reports 0 when there are none — it used to floor at 1,
    // so an empty platform claimed one studio.
    const studiosCount = organizations.length;

    /**
     * MRR from the plan each organization is actually on.
     *
     * Previously summed `studios.mrr`, a column nothing writes, then fell back
     * to a hard-coded 176800 whenever the sum was 0 — and `0 || 176800` is
     * 176800, so an empty platform reported ₹1.77L MRR and ₹21.22L ARR.
     *
     * FREE and ENTERPRISE contribute nothing: FREE is unpaid, ENTERPRISE is
     * priced per contract (-1) and cannot be inferred here.
     */
    const { BUSINESS_PLANS } = await import("./pricing.config");
    const planMrr = new Map<string, number>(
      BUSINESS_PLANS.filter((p) => p.priceMonthly > 0).map((p) => [p.dbKey, p.priceMonthly]),
    );
    const paidOrgs = organizations.filter(
      (o: any) => planMrr.has(String(o.plan ?? "").toUpperCase()) && o.settings?.is_paid === true,
    );
    const mrrTotal = paidOrgs.reduce(
      (acc: number, o: any) => acc + (planMrr.get(String(o.plan).toUpperCase()) ?? 0),
      0,
    );

    const sumAmount = (rows: any[] | null) =>
      (rows || []).reduce((acc: number, p: any) => acc + (Number(p.amount) || 0), 0);

    // Lifetime revenue. It used to fall back to today's payments when 0, which
    // silently reported a day's takings as all-time revenue.
    const revenueTotal = sumAmount(allPurchases);
    const paymentsToday = sumAmount(todayPurchases);

    const totalStorageBytes = Number(storageAssets) || 0;
    const storageUsedGb = Number((totalStorageBytes / (1024 * 1024 * 1024)).toFixed(3));
    const storageUsedMb = Number((totalStorageBytes / (1024 * 1024)).toFixed(2));

    return {
      activeUsers: usersCount ?? 0,
      studiosCount,
      paidStudiosCount: paidOrgs.length,
      mrrTotal,
      revenueTotal,
      publishedInvitations: publishedInvitesCount ?? 0,
      draftInvitations: draftInvitesCount ?? 0,
      totalInvitations: totalInvitesCount ?? 0,
      totalRsvps: rsvpsCount ?? 0,
      storageUsedGb,
      storageUsedMb,
      totalStorageBytes,
      // Uptime and worker-pool health are not instrumented. They were reported
      // as a fixed 99.98% and a fixed 4 idle workers, which is a claim this
      // system cannot make. Null means "not measured" so the UI can say so
      // instead of inventing a number.
      serverHealth: null as number | null,
      queues: { queued: queuedJobsCount ?? 0, active: activeJobsCount ?? 0 },
      failedJobsCount: failedJobsCount ?? 0,
      paymentsToday,
      recentActivity: recentAudits || [],
    };
  });

/* ───────────────────────────────────────────────────────────── 1b. Platform status */

// Environment, database reachability and which providers are configured, for the console header,
// Operations and Settings. Replaces fixed "Production" / "Connected" claims (QA 31 Dec, ISSUE-091,
// ISSUE-093).
export const adminGetPlatformStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getAppEnv } = await import("./env");
    const { razorpayMode } = await import("./platform-status");
    const { isB2Enabled } = await import("./storage-b2.server");
    const admin = supabaseAdmin as any;

    const t0 = performance.now();
    const { error } = await admin
      .from("organizations")
      .select("id", { count: "exact", head: true });
    const ms = Math.round(performance.now() - t0);

    const provider = (process.env.STORAGE_PROVIDER ?? "supabase").toLowerCase();
    const status: import("./platform-status").PlatformStatus = {
      env: getAppEnv(),
      database: { ok: !error, ms },
      payments: razorpayMode(process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET),
      storage: { provider, configured: provider === "b2" ? isB2Enabled() : true },
    };
    return status;
  });

/* ───────────────────────────────────────────────────────────── 2. List Customers */

export const adminListCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { authUsersById } = await import("./auth-users.server");

    // Paged exhaustively: with a single 200-row page, `status` below reported a
    // suspended account as active and `email_verified` reported a verified one
    // as unverified for every user past the boundary.
    const [{ data: profiles }, { data: roles }, { data: studios }, { data: orgs }, authMap] =
      await Promise.all([
        admin.from("profiles").select("*").order("created_at", { ascending: false }),
        admin.from("user_roles").select("user_id, role"),
        admin.from("studios").select("*"),
        admin.from("organizations").select("id, name"),
        authUsersById(admin),
      ]);

    // A studio's portal clients have no profiles.studio of their own, so they listed with "—"
    // and searching the studio's name missed them. Their current organization is the studio
    // (QA 31 Dec, ISSUE-098).
    const orgName = new Map<string, string>((orgs || []).map((o: any) => [o.id, o.name]));

    const roleMap = new Map<string, string>();
    (roles || []).forEach((r: any) => roleMap.set(r.user_id, r.role));

    const studioMap = new Map<string, any>();
    (studios || []).forEach((s: any) => studioMap.set(s.id, s));

    return (profiles || []).map((p: any) => {
      const authUser = authMap.get(p.id);
      return {
        id: p.id,
        email: p.email,
        full_name: p.full_name || p.email,
        // These three used to invent values for unset fields — "studio",
        // "Default Studio" and "member". That made an un-onboarded account look
        // like a fully set-up studio, and hid users left with no role at all
        // (which the user_roles INSERT-policy gap actually produced). Null now
        // means unset, and the console renders it as "—".
        user_type: p.user_type ?? null,
        studio:
          p.studio ??
          (p.current_organization_id ? orgName.get(p.current_organization_id) : null) ??
          null,
        role: roleMap.get(p.id) ?? null,
        status: authUser?.banned_until ? "suspended" : p.status || "active",
        email_verified: !!authUser?.email_confirmed_at,
        phone_verified: !!authUser?.phone_confirmed_at,
        disabled_modules: p.disabled_modules || [],
        created_at: p.created_at,
        last_sign_in_at: authUser?.last_sign_in_at || null,
      };
    });
  });

/* ───────────────────────────────────────────────────────────── 3. Customer Details */

export const adminGetCustomerDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { userId: string }) => {
    if (!data?.userId) throw new Error("User ID required");
    return data;
  })
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // This used to run as six sequential round trips, and queried `studios`
    // twice — once for the id, once for storage_gb. It is now three: the profile
    // (which decides how the studio is found), everything keyed on the user id,
    // then the two queries that genuinely need the studio id.
    const { data: profile, error: pErr } = await admin
      .from("profiles")
      .select("*")
      .eq("id", data.userId)
      .maybeSingle();

    if (pErr) throw new Error(`Profile not found: ${pErr.message}`);

    // One studios read, carrying both the id and the allocation.
    const studioQuery = profile?.current_organization_id
      ? admin
          .from("studios")
          .select("id,storage_gb")
          .eq("id", profile.current_organization_id)
          .maybeSingle()
      : profile?.email
        ? admin
            .from("studios")
            .select("id,storage_gb")
            .eq("owner_email", profile.email)
            .maybeSingle()
        : Promise.resolve({ data: null });

    const [
      { data: studio },
      { data: roles },
      { data: purchases },
      { data: invitations },
      { data: ledgers },
      { data: sessions },
      { data: audits },
      { data: notifications },
      { data: authUser },
    ] = await Promise.all([
      studioQuery,
      admin.from("user_roles").select("*").eq("user_id", data.userId),
      admin
        .from("purchases")
        .select("*")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false }),
      admin.from("invitation_accounts").select("*").eq("user_id", data.userId),
      admin
        .from("billing_ledgers")
        .select("*")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false }),
      admin
        .from("user_sessions")
        .select("*")
        .eq("user_id", data.userId)
        .order("last_activity", { ascending: false }),
      admin
        .from("audit_events")
        .select("*")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(50),
      admin
        .from("notifications")
        .select("*")
        .eq("user_id", data.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      admin.auth.admin.getUserById(data.userId),
    ]);

    const studioId = studio?.id ?? profile?.current_organization_id ?? null;

    // The storage filter used to read
    //   .or(`organization_id.eq.${studioId || "none"},owner_id.eq.…`)
    // and for a user with no studio that sent the literal `none` to a uuid
    // column. Postgres answers `22P02 invalid input syntax for type uuid`, the
    // error was discarded because only `data` was destructured, and the console
    // reported 0.0 GB used for every studio-less customer no matter what they
    // had stored. Verified against dev 2026-08-10.
    // Paged: one select returns at most 1,000 rows (PostgREST's cap), so a single read
    // under-counted every studio past its first thousand files.
    const assetsQuery = (async () => {
      const PAGE = 1000;
      const rows: Array<{ bytes: number | null }> = [];
      for (let from = 0; from < 200_000; from += PAGE) {
        const base = admin.from("storage_assets").select("bytes");
        const scoped = studioId
          ? base.or(`organization_id.eq.${studioId},owner_id.eq.${data.userId}`)
          : base.eq("owner_id", data.userId);
        const { data: page, error } = await scoped
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) return { data: null, error };
        rows.push(...(page ?? []));
        if (!page || page.length < PAGE) break;
      }
      return { data: rows, error: null };
    })();

    const [{ data: subscriptions }, { data: assets, error: assetsErr }] = await Promise.all([
      studioId
        ? admin
            .from("subscriptions")
            .select("*")
            .eq("studio_id", studioId)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
      assetsQuery,
    ]);

    // Surfaced rather than swallowed: a failure here means the number below is
    // wrong, and a wrong storage figure is worse than a visible error.
    if (assetsErr) throw new Error(`Failed to total storage: ${assetsErr.message}`);

    const usedBytes = (assets || []).reduce(
      (acc: number, curr: any) => acc + (Number(curr.bytes) || 0),
      0,
    );
    const usedGbValue = usedBytes / (1024 * 1024 * 1024);

    // The allowance the customer actually has: plan included GB, an add-on in force, or the 5 GB
    // trial cap — the same resolver the upload quota check and their dashboard use. This read
    // studios.storage_gb, which is the add-on only (0 = "no add-on"), and fell back to 10 GB, so a
    // Studio-plan customer on 250 GB showed "0 GB / 10 GB" (QA 31 Dec, ISSUE-092).
    let allocatedBytes: number | null = null;
    if (profile?.current_organization_id) {
      try {
        const { resolveUserPermissions } = await import("./permissions");
        const perms = await resolveUserPermissions(data.userId);
        allocatedBytes = Math.max(0, Number(perms.maxStorageMb) || 0) * 1024 * 1024;
      } catch {
        allocatedBytes = null;
      }
    }
    const allocatedGbValue =
      allocatedBytes !== null
        ? allocatedBytes / (1024 * 1024 * 1024)
        : Number(studio?.storage_gb) > 0
          ? Number(studio.storage_gb)
          : 0;

    return {
      profile: {
        ...profile,
        email_confirmed_at: authUser?.user?.email_confirmed_at,
        phone_confirmed_at: authUser?.user?.phone_confirmed_at,
        banned_until: authUser?.user?.banned_until,
      },
      roles: roles || [],
      permissions: (roles || []).map((r: any) => r.role),
      subscriptions: subscriptions || [],
      purchases: purchases || [],
      invitations: invitations || [],
      // Set when this is a studio's portal client: their invitation's "paid" is the studio's
      // unlock, not a purchase (ISSUE-108).
      studioClientOf: invitations?.length
        ? ((await studioClientNames(admin, [data.userId])).get(data.userId) ?? null)
        : null,
      billing: ledgers || [],
      storage: {
        allocatedGb: Number(allocatedGbValue.toFixed(1)),
        usedGb: Number(usedGbValue.toFixed(1)),
        // Exact figures for display; the GB values above round a 5 MB studio to 0.0.
        usedBytes,
        allocatedBytes: allocatedBytes ?? allocatedGbValue * 1024 * 1024 * 1024,
      },
      sessions: sessions || [],
      audit: audits || [],
      notifications: notifications || [],
      modules: profile?.disabled_modules || [],
    };
  });

/* ───────────────────────────────────────────────────────────── 4. Customer Action Buttons */

export const adminCustomerAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      userId: string;
      action:
        | "suspend"
        | "reactivate"
        | "reset_password"
        | "verify_email"
        | "verify_phone"
        | "unlock_account"
        | "force_logout";
      reason?: string;
    }) => {
      if (!data?.userId || !data?.action) throw new Error("User ID and action required");
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    if (data.action === "suspend") {
      await admin.auth.admin.updateUserById(data.userId, { ban_duration: "876600h" });
      await admin.from("profiles").update({ status: "suspended" }).eq("id", data.userId);
    } else if (data.action === "reactivate" || data.action === "unlock_account") {
      await admin.auth.admin.updateUserById(data.userId, { ban_duration: "0h" });
      await admin.from("profiles").update({ status: "active" }).eq("id", data.userId);
    } else if (data.action === "verify_email") {
      await admin.auth.admin.updateUserById(data.userId, { email_confirm: true });
    } else if (data.action === "verify_phone") {
      await admin.auth.admin.updateUserById(data.userId, { phone_confirm: true });
    } else if (data.action === "force_logout") {
      await admin.from("user_sessions").update({ revoked: true }).eq("user_id", data.userId);
    }

    // Log Audit Event
    await admin.from("audit_events").insert({
      user_id: data.userId,
      event_type: `customer_${data.action}`,
      details: {
        performed_by: context.userId,
        reason: data.reason || "Platform Administration action",
      },
    });

    return { ok: true, action: data.action };
  });

/* ───────────────────────────────────────────────────────────── 5. Subscription Management */

export const adminSubscriptionAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      userId: string;
      action:
        | "upgrade"
        | "downgrade"
        | "pause"
        | "resume"
        | "cancel"
        | "renew"
        | "expire"
        | "extend"
        | "grant_trial";
      targetPlan?: SubscriptionPlan;
      extendDays?: number;
      reason: string;
    }) => {
      if (!data?.userId || !data?.action || !data?.reason) {
        throw new Error("User ID, action, and mandatory reason required");
      }
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Resolve studioId from profile
    const { data: profile } = await admin
      .from("profiles")
      .select("email, current_organization_id")
      .eq("id", data.userId)
      .single();

    let studioId = profile?.current_organization_id;
    if (profile && !studioId) {
      const { data: std } = await admin
        .from("studios")
        .select("id")
        .eq("owner_email", profile.email)
        .maybeSingle();
      if (std) {
        studioId = std.id;
      }
    }

    const { data: orgData } = studioId
      ? await admin
          .from("organizations")
          .select("plan, settings, trial_ends_at")
          .eq("id", studioId)
          .maybeSingle()
      : { data: null };

    // "Extend Plan Validity" sends no target plan. It used to fall back to STUDIO, which
    // silently moved a Creator studio onto Studio; keep the plan the org is on instead.
    const currentPlan = orgData?.plan ? String(orgData.plan).toUpperCase() : null;
    const newPlan = data.targetPlan || currentPlan || "STUDIO";
    const planId = newPlan.toLowerCase();
    let originalPrice = 0;
    let finalPrice = 0;
    let discount = 0;
    let promoId: string | null = null;
    let isFounder = false;
    let expiry: string | null = null;

    try {
      const { resolvePromotion } = await import("./promotion");
      const { fetchPricingContext } = await import("./promotion.server");
      const { promotions, offerActive } = await fetchPricingContext();
      const pricing = resolvePromotion(planId, "monthly", {}, offerActive, promotions);
      originalPrice = pricing.originalPrice;
      finalPrice = pricing.finalPrice;
      discount = pricing.discountAmount;
      promoId = pricing.promotionApplied ? pricing.promotionApplied.id : null;
      isFounder = pricing.founderStatus;
      expiry = pricing.priceLockExpiry;
    } catch (e) {
      console.warn("Could not resolve promotion in adminSubscriptionAction:", e);
    }

    if (!studioId) {
      const { data: newStd } = await admin
        .from("studios")
        .insert({
          name: profile?.email ? profile.email.split("@")[0] + "'s Studio" : "Studio",
          owner_email: profile?.email || "",
          plan: newPlan,
          status: "active",
        })
        .select()
        .single();
      if (newStd) {
        studioId = newStd.id;
      }
    }

    if (studioId) {
      const currentSettings = orgData?.settings || {};
      const { orgBillingUpdateFor } = await import("./subscription-admin");
      const { TRIAL_DAYS, invalidateSubscriptionState } = await import("./subscription.server");
      // is_paid and trial_ends_at must move together: the server lock reads both, and leaving
      // an old trial date on a paid org locked a paying studio out of its data.
      const billing = orgBillingUpdateFor(
        data.action,
        { isPaid: currentSettings.is_paid === true, trialEndsAt: orgData?.trial_ends_at ?? null },
        { extendDays: data.extendDays, trialDays: TRIAL_DAYS },
      );
      const newSettings = { ...currentSettings, is_paid: billing.isPaid };

      const { error: orgErr } = await admin
        .from("organizations")
        .update({
          plan: newPlan,
          settings: newSettings,
          ...(billing.trialEndsAt !== undefined ? { trial_ends_at: billing.trialEndsAt } : {}),
        })
        .eq("id", studioId);
      if (orgErr) {
        throw new Error(`Failed to update the organization: ${orgErr.message}`);
      }
      // The lock caches each user's state for 30s; drop it so the change shows on the next load.
      invalidateSubscriptionState(data.userId);

      await admin
        .from("studios")
        .update({
          plan: newPlan,
          status:
            data.action === "expire"
              ? "Expired"
              : data.action === "cancel"
                ? "Cancelled"
                : "active",
        })
        .eq("id", studioId);
    }

    // 1. Update/Insert Subscription Record
    const { data: existingSub } = await admin
      .from("subscriptions")
      .select("id")
      .eq("studio_id", studioId)
      .maybeSingle();

    const subPayload = {
      studio_id: studioId,
      plan: newPlan,
      status:
        data.action === "pause" ? "Paused" : data.action === "cancel" ? "Cancelled" : "Active",
      renews_at: data.extendDays
        ? new Date(Date.now() + data.extendDays * 86400000).toISOString()
        : new Date(Date.now() + 30 * 86400000).toISOString(),
      updated_at: new Date().toISOString(),
      amount: finalPrice,
      promotion_id: promoId,
      original_price: originalPrice,
      discount: discount,
      final_price: finalPrice,
      founder_status: isFounder,
      subscription_date: new Date().toISOString(),
      price_lock_expiry: expiry,
    };

    if (existingSub) {
      await admin.from("subscriptions").update(subPayload).eq("id", existingSub.id);
    } else {
      await admin.from("subscriptions").insert(subPayload);
    }

    // 1b. Sync selected_plan in invitation_accounts
    try {
      await admin
        .from("invitation_accounts")
        .update({
          selected_plan: newPlan,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", data.userId);
    } catch {
      /* ignore if row doesn't exist yet */
    }

    // 2. Subscription History
    await admin.from("subscription_history").insert({
      studio_id: studioId,
      user_id: data.userId,
      new_plan: newPlan,
      action: data.action,
      reason: data.reason,
      performed_by: context.userId,
    });

    // 3. Audit Log
    await admin.from("audit_events").insert({
      user_id: data.userId,
      event_type: `subscription_${data.action}`,
      details: {
        new_plan: newPlan,
        extend_days: data.extendDays,
        reason: data.reason,
        performed_by: context.userId,
      },
    });

    // 4. User Notification
    await admin.from("notifications").insert({
      user_id: data.userId,
      title: `Subscription Updated: ${data.action.toUpperCase()}`,
      message: `Your Ryzion OS subscription plan has been updated to ${newPlan}. Reason: ${data.reason}`,
      type: "subscription",
    });

    return { ok: true, plan: newPlan, action: data.action };
  });

/* ───────────────────────────────────────────────────────────── 6. Purchase Grant (Offline & Online) */

export const adminGrantPurchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      userId: string;
      itemType: PurchaseItem;
      amount: number;
      paymentMethod: PaymentMethod;
      referenceNumber?: string;
      reason: string;
    }) => {
      if (!data?.userId || !data?.itemType || !data?.paymentMethod || !data?.reason) {
        throw new Error("User ID, Item Type, Payment Method, and Reason are mandatory");
      }
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const invoiceId = `INV-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;
    const refNum = data.referenceNumber?.trim() || `REF-${invoiceId}`;

    // Resolve studioId from profile
    const { data: profile } = await admin
      .from("profiles")
      .select("email, current_organization_id")
      .eq("id", data.userId)
      .single();

    let studioId = profile?.current_organization_id;
    if (profile && !studioId) {
      const { data: std } = await admin
        .from("studios")
        .select("id")
        .eq("owner_email", profile.email)
        .maybeSingle();
      if (std) {
        studioId = std.id;
      }
    }

    if (!studioId) {
      const { data: newStd } = await admin
        .from("studios")
        .insert({
          name: profile?.email ? profile.email.split("@")[0] + "'s Studio" : "Studio",
          owner_email: profile?.email || "",
          plan: "FREE",
          status: "active",
        })
        .select()
        .single();
      if (newStd) {
        studioId = newStd.id;
      }
    }

    // 1. Core Production Account Activation & Upgrade
    const isPublishGrant =
      (data.itemType as string) === "Publish Invitation" ||
      (data.itemType as string) === "Premium Invitation" ||
      (data.itemType as string) === "invitation_website";

    const isStorageGrant =
      data.itemType === "Extra Storage" || data.itemType.startsWith("storage_");

    const targetPlan = data.itemType === "Premium Invitation" ? "PREMIUM" : "STANDARD";

    try {
      if (isPublishGrant) {
        const { data: existing } = await admin
          .from("invitation_accounts")
          .select("id")
          .eq("user_id", data.userId)
          .maybeSingle();

        if (existing) {
          await admin
            .from("invitation_accounts")
            .update({
              payment_status: "paid",
              status: "published",
              selected_plan: targetPlan,
              updated_at: new Date().toISOString(),
            })
            .eq("user_id", data.userId);
        } else {
          await admin.from("invitation_accounts").insert({
            user_id: data.userId,
            bride_name: "Bride",
            groom_name: "Groom",
            event_date: "2026-11-20",
            slug: `invitation-${Date.now().toString().slice(-4)}`,
            payment_status: "paid",
            status: "published",
            selected_plan: targetPlan,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        }

        const planId = targetPlan === "PREMIUM" ? "premium" : "starter";
        let originalPrice = 0;
        let finalPrice = 0;
        let discount = 0;
        let promoId: string | null = null;
        let isFounder = false;
        let expiry: string | null = null;

        try {
          const { resolvePromotion } = await import("./promotion");
          const { fetchPricingContext } = await import("./promotion.server");
          const { promotions, offerActive } = await fetchPricingContext();
          const pricing = resolvePromotion(planId, "one-time", {}, offerActive, promotions);
          originalPrice = pricing.originalPrice;
          finalPrice = pricing.finalPrice;
          discount = pricing.discountAmount;
          promoId = pricing.promotionApplied ? pricing.promotionApplied.id : null;
          isFounder = pricing.founderStatus;
          expiry = pricing.priceLockExpiry;
        } catch (e) {
          console.warn("Could not resolve promotion in adminGrantPurchase:", e);
        }

        // Upsert active subscription record
        const { data: existingSub } = await admin
          .from("subscriptions")
          .select("id")
          .eq("studio_id", studioId)
          .maybeSingle();

        const subPayload = {
          studio_id: studioId,
          plan: targetPlan,
          status: "Active",
          renews_at: new Date(Date.now() + 365 * 86400000).toISOString(),
          updated_at: new Date().toISOString(),
          amount: finalPrice,
          promotion_id: promoId,
          original_price: originalPrice,
          discount: discount,
          final_price: finalPrice,
          founder_status: isFounder,
          subscription_date: new Date().toISOString(),
          price_lock_expiry: expiry,
        };

        if (existingSub) {
          await admin.from("subscriptions").update(subPayload).eq("id", existingSub.id);
        } else {
          await admin.from("subscriptions").insert(subPayload);
        }
      } else if (isStorageGrant) {
        const { data: inv } = await admin
          .from("invitation_accounts")
          .select("storage_limit_mb")
          .eq("user_id", data.userId)
          .maybeSingle();
        // `??` not `||`: an account whose limit is genuinely 0 must grant from
        // 0, not from the 10 GB default. `|| 10240` handed them 20 GB.
        const curLimit = inv?.storage_limit_mb ?? 10240;
        await admin
          .from("invitation_accounts")
          .update({
            storage_limit_mb: curLimit + 10240,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", data.userId);
      }
    } catch (err) {
      console.error("Failed updating invitation_accounts during grant purchase:", err);
    }

    // 2. Insert Purchases Record
    let purchaseId = `pur-${Date.now()}`;
    try {
      const { data: purchase } = await admin
        .from("purchases")
        .insert({
          user_id: data.userId,
          studio_id: studioId,
          item_type: data.itemType,
          amount: data.amount,
          payment_method: data.paymentMethod,
          reference_number: refNum,
          reason: data.reason,
          granted_by: context.userId,
          invoice_id: invoiceId,
          status: "completed",
        })
        .select("id")
        .single();

      if (purchase?.id) purchaseId = purchase.id;
    } catch (err) {
      console.error("Failed recording purchase row:", err);
    }

    // 3. Billing Ledger
    try {
      await admin.from("billing_ledgers").insert({
        user_id: data.userId,
        studio_id: studioId,
        purchase_id: purchaseId,
        amount: data.amount,
        type: "debit",
        description: `Manual Grant: ${data.itemType} (${data.paymentMethod} - Ref: ${refNum})`,
      });
    } catch {
      /* ignore */
    }

    // 4. Audit Event
    try {
      await admin.from("audit_events").insert({
        user_id: data.userId,
        event_type: "purchase_granted",
        details: {
          item_type: data.itemType,
          amount: data.amount,
          payment_method: data.paymentMethod,
          reference_number: refNum,
          reason: data.reason,
          invoice_id: invoiceId,
          granted_by: context.userId,
        },
      });
    } catch {
      /* ignore */
    }

    // 5. User Notification
    try {
      await admin.from("notifications").insert({
        user_id: data.userId,
        title: `Purchase Granted: ${data.itemType}`,
        message: `You have been granted ${data.itemType}. Account updated to Paid / Active. Invoice: ${invoiceId}`,
        type: "purchase",
      });
    } catch {
      /* ignore */
    }

    return { ok: true, invoiceId, purchaseId };
  });

/* ───────────────────────────────────────────────────────────── 7. Impersonation */

export const adminStartImpersonation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { targetUserId: string; reason: string }) => {
    if (!data?.targetUserId || !data?.reason) {
      throw new Error("Target User ID and Reason required for impersonation");
    }
    return data;
  })
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: targetProfile, error: tErr } = await admin
      .from("profiles")
      .select("id, email, full_name")
      .eq("id", data.targetUserId)
      .single();

    if (tErr || !targetProfile) throw new Error("Target user profile not found");

    const impersonatorId = context.realUserId || context.userId;

    // Close any existing active impersonation logs first
    await admin
      .from("impersonation_logs")
      .update({ ended_at: new Date().toISOString() })
      .eq("impersonator_id", impersonatorId)
      .is("ended_at", null);

    // Impersonation log
    await admin.from("impersonation_logs").insert({
      impersonator_id: impersonatorId,
      target_user_id: data.targetUserId,
      reason: data.reason,
    });

    // Audit Event
    await admin.from("audit_events").insert({
      user_id: impersonatorId,
      event_type: "impersonation_started",
      details: {
        target_user_id: data.targetUserId,
        target_email: targetProfile.email,
        reason: data.reason,
      },
    });

    return {
      ok: true,
      impersonatedUser: {
        id: targetProfile.id,
        email: targetProfile.email,
        full_name: targetProfile.full_name,
      },
    };
  });

// Allow-expired: the escape hatch. If the impersonated tenant's trial is expired, the enforcing
// middleware would block this too, stranding the superadmin inside a locked tenant with no way out.
export const adminExitImpersonation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuthAllowExpired])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const impersonatorId = context.realUserId || context.userId;

    // Update ended_at on active impersonation logs
    await admin
      .from("impersonation_logs")
      .update({ ended_at: new Date().toISOString() })
      .eq("impersonator_id", impersonatorId)
      .is("ended_at", null);

    await admin.from("audit_events").insert({
      user_id: impersonatorId,
      event_type: "impersonation_ended",
      details: { performed_by: impersonatorId },
    });

    return { ok: true };
  });

/* ───────────────────────────────────────────────────────────── 8. Per-User Module Control */

export const adminUpdateUserModules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { userId: string; disabledModules: string[] }) => {
    if (!data?.userId || !Array.isArray(data?.disabledModules)) {
      throw new Error("User ID and disabledModules array required");
    }
    return data;
  })
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    await admin
      .from("profiles")
      .update({ disabled_modules: data.disabledModules })
      .eq("id", data.userId);

    await admin.from("audit_events").insert({
      user_id: data.userId,
      event_type: "module_visibility_changed",
      details: { disabled_modules: data.disabledModules, updated_by: context.userId },
    });

    return { ok: true, disabledModules: data.disabledModules };
  });

/* ───────────────────────────────────────────────────────────── 10. Dynamic Pricing & Offers Admin Management */

export const adminUpdatePlanPricing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      planCode: string;
      name?: string;
      priceMonthly?: number;
      priceYearly?: number;
      offerPriceMonthly?: number;
      offerPriceYearly?: number;
      offerBadge?: string;
      headline?: string;
      maxTeamMembers?: number;
      maxClients?: number;
      maxEvents?: number;
      storageIncludedGb?: number;
      features?: string[];
    }) => data,
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const payload: Record<string, any> = {};
    if (data.name !== undefined) payload.name = data.name;
    if (data.priceMonthly !== undefined) payload.price_monthly = data.priceMonthly;
    if (data.priceYearly !== undefined) payload.price_yearly = data.priceYearly;
    if (data.offerPriceMonthly !== undefined) payload.offer_price_monthly = data.offerPriceMonthly;
    if (data.offerPriceYearly !== undefined) payload.offer_price_yearly = data.offerPriceYearly;
    if (data.offerBadge !== undefined) payload.offer_badge = data.offerBadge;
    if (data.headline !== undefined) payload.headline = data.headline;
    if (data.maxTeamMembers !== undefined) payload.max_team_members = data.maxTeamMembers;
    if (data.maxClients !== undefined) payload.max_clients = data.maxClients;
    if (data.maxEvents !== undefined) payload.max_events = data.maxEvents;
    if (data.storageIncludedGb !== undefined) payload.storage_included_gb = data.storageIncludedGb;
    if (data.features !== undefined) payload.features = data.features;

    const { error } = await admin.from("plans").update(payload).eq("code", data.planCode);

    if (error) throw error;

    await admin.from("audit_events").insert({
      user_id: context.userId,
      event_type: "plan_pricing_updated",
      details: { plan_code: data.planCode, payload },
    });

    return { ok: true, planCode: data.planCode };
  });

export const adminUpdatePricingOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      code: string;
      bannerText?: string;
      discountPercent?: number;
      badgeLabel?: string;
      // null clears the countdown. Previously the form coerced an empty field to
      // undefined, which the handler skipped, so a countdown once set could never
      // be removed — only pushed further out.
      countdownEndAt?: string | null;
      active?: boolean;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Typed rather than Record<string, any>: the previous version cast the client to
    // `any`, which is how a filter on a non-existent row went unnoticed.
    const payload: {
      banner_text?: string;
      discount_percent?: number;
      badge_label?: string;
      countdown_end_at?: string | null;
      active?: boolean;
    } = {};
    if (data.bannerText !== undefined) payload.banner_text = data.bannerText;
    if (data.discountPercent !== undefined) payload.discount_percent = data.discountPercent;
    if (data.badgeLabel !== undefined) payload.badge_label = data.badgeLabel;
    if (data.countdownEndAt !== undefined) payload.countdown_end_at = data.countdownEndAt;
    if (data.active !== undefined) payload.active = data.active;

    // Target the row that exists rather than the code the form happens to default to.
    // This previously filtered on data.code — "LAUNCH25" — while the seeded row is
    // FOUNDER_OFFER, so it matched zero rows and the swallowed result hid it. The
    // update is also no longer wrapped in a try/catch: a save the superadmin is told
    // succeeded must actually have changed something.
    const { data: existing, error: readErr } = await supabaseAdmin
      .from("pricing_offers")
      .select("code")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (readErr) throw new Error(`Could not read the offer row: ${readErr.message}`);

    const { data: saved, error: writeErr } = await supabaseAdmin
      .from("pricing_offers")
      .update(payload)
      .eq("code", existing?.code ?? data.code)
      .select("code")
      .maybeSingle();
    if (writeErr) throw new Error(`Could not save the offer: ${writeErr.message}`);
    if (!saved) {
      throw new Error(
        `No offer row matched "${existing?.code ?? data.code}" — nothing was saved. Seed pricing_offers first.`,
      );
    }

    // The offer gates pricing on both the page and every checkout path, and both read
    // through a 60s cache. Drop it so the change is live immediately.
    const { invalidateFounderOfferCache } = await import("@/lib/promotion.server");
    invalidateFounderOfferCache();

    return { ok: true, code: data.code };
  });

export const adminUpdateStoragePack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      code: string;
      name?: string;
      sizeGb?: number;
      priceMonthly?: number;
      priceYearly?: number;
      active?: boolean;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const admin = supabaseAdmin as any;

      const payload: Record<string, any> = {};
      if (data.name !== undefined) payload.name = data.name;
      if (data.sizeGb !== undefined) payload.size_gb = data.sizeGb;
      if (data.priceMonthly !== undefined) payload.price_monthly = data.priceMonthly;
      if (data.priceYearly !== undefined) payload.price_yearly = data.priceYearly;
      if (data.active !== undefined) payload.active = data.active;

      await admin.from("storage_pricing_packs").update(payload).eq("code", data.code);
    } catch (err) {
      // Ignore missing table error
    }

    return { ok: true, code: data.code };
  });

export const adminUpdatePricingCMS = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { key: string; payload: any }) => data)
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Postgres is the only store. The filesystem copy this used to write alongside
    // could not persist on a serverless deploy, and having two stores meant the page
    // read whichever one happened to answer.
    const { error } = await supabaseAdmin
      .from("pricing_cms")
      .upsert(
        { key: data.key, data: data.payload, updated_at: new Date().toISOString() },
        { onConflict: "key" },
      );
    if (error) throw new Error(`Could not save "${data.key}": ${error.message}`);

    return { ok: true, key: data.key };
  });

/** Collapses pricing_cms rows into the `{ hero, faqs, addons, ... }` object the page reads. */
async function readPricingCms(): Promise<Record<string, any>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("pricing_cms").select("key, data");
  if (error || !data) return {};
  return Object.fromEntries(data.map((row: any) => [row.key, row.data]));
}

export const getPricingCMS = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await readPricingCms();
  } catch {
    return {};
  }
});

/**
 * Everything the public pricing page renders from.
 *
 * Reads Postgres, not the filesystem. The previous implementation read a JSON file
 * under process.cwd(), which does not survive a serverless deploy — the file was
 * never found, so this always returned its compiled-in defaults and the admin's
 * pricing screens had no effect on the live page.
 *
 * Failure is deliberately silent and empty rather than partial: PricingPage falls
 * back to src/lib/pricing.config.ts whenever `plans` or `storagePacks` is empty, and
 * that config is also what the checkout paths charge from. Returning half a price
 * list would quote numbers nobody is going to be billed.
 */
export const getPublicPricingData = createServerFn({ method: "GET" }).handler(async () => {
  const empty = {
    plans: [] as any[],
    storagePacks: [] as any[],
    offer: null as any,
    cms: {} as Record<string, any>,
    promotions: [] as any[],
    offerLive: true,
  };

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { fetchActivePromotionsFromDb, fetchFounderOfferFromDb } =
      await import("@/lib/promotion.server");

    const [plansRes, packsRes, cms, promotions, offer] = await Promise.all([
      supabaseAdmin
        .from("plans")
        .select(
          "code, name, headline, price_monthly, price_yearly, offer_price_monthly, offer_price_yearly, storage_included_gb, max_team_members, features",
        )
        .eq("active", true),
      supabaseAdmin
        .from("storage_pricing_packs")
        .select("code, name, size_gb, price_monthly, price_yearly")
        .eq("active", true)
        .order("size_gb", { ascending: true }),
      readPricingCms(),
      fetchActivePromotionsFromDb(),
      fetchFounderOfferFromDb(),
    ]);

    if (plansRes.error) console.warn("[pricing] plans read failed:", plansRes.error.message);
    if (packsRes.error) console.warn("[pricing] packs read failed:", packsRes.error.message);

    return {
      plans: plansRes.error ? [] : (plansRes.data ?? []),
      storagePacks: packsRes.error ? [] : (packsRes.data ?? []),
      offer,
      cms,
      promotions,
      // The one value the page and every billing path must agree on. See
      // resolveFounderOfferState in promotion.server.ts.
      offerLive: offer.live,
    };
  } catch (err) {
    console.warn("[pricing] public read failed, using static config:", (err as Error).message);
    return empty;
  }
});

import { z } from "zod";

const AdminCreateCustomerInput = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  studioName: z.string().min(2),
  plan: z.enum(["creator", "studio"]),
  isPaid: z.boolean(),
});

export const adminCreateCustomer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => AdminCreateCustomerInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // 1. Check for duplicate email in profiles
    const { data: extEmail } = await admin
      .from("profiles")
      .select("id")
      .eq("email", data.email.trim().toLowerCase())
      .maybeSingle();

    if (extEmail) {
      throw new Error("Email already registered");
    }

    // 2. Create Auth User
    const { data: authUser, error: authErr } = await admin.auth.admin.createUser({
      email: data.email.trim().toLowerCase(),
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: data.fullName,
      },
    });

    if (authErr || !authUser.user) {
      throw new Error(authErr?.message ?? "Failed to create auth credentials");
    }

    const userId = authUser.user.id;

    // 3. Create Profile
    const { error: profErr } = await admin.from("profiles").insert({
      id: userId,
      email: data.email.trim().toLowerCase(),
      full_name: data.fullName,
      studio: data.studioName.trim(),
    });

    if (profErr) {
      // Cleanup auth user on profile failure
      await admin.auth.admin.deleteUser(userId);
      throw new Error(profErr.message);
    }

    // 4. Create Organization Workspace
    const slug =
      data.studioName.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + userId.slice(0, 8);
    const { data: org, error: orgErr } = await admin
      .from("organizations")
      .insert({
        name: data.studioName.trim(),
        slug,
        company_type: "photography",
        created_by: userId,
        plan: data.plan,
        settings: {
          is_paid: data.isPaid,
        },
      })
      .select("id")
      .single();

    if (orgErr || !org) {
      await admin.auth.admin.deleteUser(userId);
      throw new Error(orgErr?.message ?? "Failed to create organization workspace");
    }

    // 5. Create Organization Member (Owner)
    const { error: memErr } = await admin.from("organization_members").insert({
      organization_id: org.id,
      user_id: userId,
      role: "owner",
      accepted_at: new Date().toISOString(),
    });

    if (memErr) {
      await admin.auth.admin.deleteUser(userId);
      throw new Error(memErr.message);
    }

    // 6. Assign Owner Role in user_roles
    await admin.from("user_roles").insert({
      user_id: userId,
      role: "admin", // admin maps to studio owner role
    });

    // 7. Update profile link to current organization
    await admin
      .from("profiles")
      .update({
        user_type: "STUDIO",
        company_type: "photography",
        current_organization_id: org.id,
      })
      .eq("id", userId);

    // 8. Create studio subscription record if marked as paid
    if (data.isPaid) {
      try {
        await admin.from("studios").insert({
          id: org.id,
          name: data.studioName.trim(),
          owner_email: data.email.trim().toLowerCase(),
          plan: data.plan.toUpperCase(),
          status: "active",
        });

        await admin.from("subscriptions").insert({
          studio_id: org.id,
          plan: data.plan.toUpperCase(),
          status: "Active",
          renews_at: new Date(Date.now() + 30 * 86400000).toISOString(),
          amount: data.plan === "studio" ? 1299 : 599,
          original_price: data.plan === "studio" ? 1299 : 599,
          final_price: data.plan === "studio" ? 1299 : 599,
          subscription_date: new Date().toISOString(),
        });
      } catch (err) {
        console.warn("Failed to create paid records in platforms admin:", err);
      }
    }

    return { ok: true, userId, orgId: org.id };
  });

/* ───────────────────────────────────────────────────────────── 16. Invitation Accounts Management */

export const adminListInvitationAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // No PostgREST embed here: invitation_accounts.user_id references
    // auth.users(id), not public.profiles(id), so there is no FK for PostgREST to
    // follow and `profiles:user_id(...)` fails with "Could not find a relationship
    // ... in the schema cache" on every call. Fetch and join in JS, the same shape
    // adminListUsers uses. The `profiles` key is preserved because the console
    // reads acc.profiles?.email.
    // Page explicitly: PostgREST caps a response at 1000 rows, so an unbounded
    // select silently truncates the console to the newest page and the operator
    // has no way to tell a short list from a capped one.
    const PAGE = 1000;
    const accounts: any[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await admin
        .from("invitation_accounts")
        .select("*")
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE - 1);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      accounts.push(...data);
      if (data.length < PAGE) break;
    }

    if (!accounts.length) return [];

    const userIds = [...new Set(accounts.map((a: any) => a.user_id).filter(Boolean))];

    // Chunk the profile lookup: `.in()` is a query-string filter and UUIDs are
    // ~37 bytes each, so a few hundred ids would overflow the request line.
    const ID_CHUNK = 100;
    const profileMap = new Map<string, { email: string | null; full_name: string | null }>();
    for (let i = 0; i < userIds.length; i += ID_CHUNK) {
      const chunk = userIds.slice(i, i + ID_CHUNK);
      const { data: profiles, error: profErr } = await admin
        .from("profiles")
        .select("id, email, full_name")
        .in("id", chunk);
      if (profErr) throw new Error(profErr.message);
      (profiles ?? []).forEach((p: any) =>
        profileMap.set(p.id, { email: p.email ?? null, full_name: p.full_name ?? null }),
      );
    }

    const studioClientOf = await studioClientNames(admin, userIds);

    return accounts.map((a: any) => ({
      ...a,
      profiles: profileMap.get(a.user_id) ?? null,
      studio_client_of: studioClientOf.get(a.user_id) ?? null,
    }));
  });

/**
 * Which of these users are a studio's portal clients, and of which studio. A studio's client is
 * linked from the studio's CRM lead (crm_leads.client_user_id); a direct invitation customer has
 * no lead. Organization membership can't tell them apart: direct customers are "client" members
 * of their own wedding workspace too.
 *
 * The console listed every studio client's invitation row as "STARTER (₹499) PAID", as if they
 * had bought the plan from Ryzion OS. Their payment_status only mirrors the studio unlocking the
 * client's features (QA 31 Dec, ISSUE-108).
 */
async function studioClientNames(admin: any, userIds: string[]): Promise<Map<string, string>> {
  const ID_CHUNK = 100;
  const orgOf = new Map<string, string>();
  for (let i = 0; i < userIds.length; i += ID_CHUNK) {
    const { data, error } = await admin
      .from("crm_leads")
      .select("client_user_id, organization_id")
      .in("client_user_id", userIds.slice(i, i + ID_CHUNK));
    if (error) throw new Error(error.message);
    (data ?? []).forEach((l: any) => {
      if (l.client_user_id && l.organization_id) orgOf.set(l.client_user_id, l.organization_id);
    });
  }
  if (!orgOf.size) return new Map();

  const orgIds = [...new Set(orgOf.values())];
  const orgName = new Map<string, string>();
  for (let i = 0; i < orgIds.length; i += ID_CHUNK) {
    const { data, error } = await admin
      .from("organizations")
      .select("id, name")
      .in("id", orgIds.slice(i, i + ID_CHUNK));
    if (error) throw new Error(error.message);
    (data ?? []).forEach((o: any) => orgName.set(o.id, o.name || "a studio"));
  }

  const out = new Map<string, string>();
  orgOf.forEach((orgId, userId) => out.set(userId, orgName.get(orgId) ?? "a studio"));
  return out;
}

export const adminGrantInvitationAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      invitationAccountId?: string;
      userId?: string;
      plan: "STANDARD" | "PREMIUM";
      paymentStatus: "paid" | "pending";
      status?: "draft" | "published";
      paymentMethod?: PaymentMethod;
      notes?: string;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    let targetAccountId = data.invitationAccountId;
    const targetUserId = data.userId;

    if (!targetAccountId && targetUserId) {
      const { data: existing } = await admin
        .from("invitation_accounts")
        .select("id")
        .eq("user_id", targetUserId)
        .maybeSingle();

      if (existing) {
        targetAccountId = existing.id;
      } else {
        const { data: newAcc, error: createErr } = await admin
          .from("invitation_accounts")
          .insert({
            user_id: targetUserId,
            bride_name: "Bride",
            groom_name: "Groom",
            event_date: new Date().toISOString().slice(0, 10),
            slug: `invitation-${Date.now().toString().slice(-4)}`,
            payment_status: data.paymentStatus,
            status: data.status || "published",
            selected_plan: data.plan,
            // A real design: the one a new site starts from. ('classic'/'premium-gold' were never
            // templates; the plan lives in selected_plan.)
            template_id: (await import("@/lib/builder-types")).DEFAULT_TEMPLATE.id,
          })
          .select()
          .single();

        if (createErr) throw new Error(createErr.message);
        targetAccountId = newAcc.id;
      }
    }

    if (!targetAccountId) {
      throw new Error("Invitation Account ID or User ID is required");
    }

    const updatePayload: any = {
      payment_status: data.paymentStatus,
      // The plan is selected_plan — what canUsePremiumDesigns and checkout read. This used to
      // write the plan into template_id instead, which left a granted Pro account unable to use
      // Premium designs and reset the customer's chosen design on every grant.
      selected_plan: data.plan,
      updated_at: new Date().toISOString(),
    };

    if (data.status) {
      updatePayload.status = data.status;
    }

    const { data: acc, error } = await admin
      .from("invitation_accounts")
      .update(updatePayload)
      .eq("id", targetAccountId)
      .select("*, profiles:user_id(email)")
      .single();

    if (error) throw new Error(error.message);

    if (acc?.user_id) {
      await admin
        .from("crm_leads")
        .update({ is_features_unlocked: data.paymentStatus === "paid" })
        .eq("client_user_id", acc.user_id);

      const { data: prof } = await admin
        .from("profiles")
        .select("current_organization_id")
        .eq("id", acc.user_id)
        .maybeSingle();

      if (prof?.current_organization_id) {
        await admin
          .from("organizations")
          .update({
            settings: { is_paid: data.paymentStatus === "paid" },
            plan: data.plan === "PREMIUM" ? "PREMIUM" : "CREATOR",
          })
          .eq("id", prof.current_organization_id);
      }
    }

    await admin.from("purchases").insert({
      user_id: acc.user_id,
      item_name: data.plan === "PREMIUM" ? "Premium Invitation" : "Publish Invitation",
      amount: data.plan === "PREMIUM" ? 899 : 499,
      payment_method: data.paymentMethod || "Manual",
      payment_reference: data.notes || "Granted by Superadmin",
      status: "Completed",
    });

    return { ok: true, account: acc };
  });

export const adminCreateInvitationUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      email: string;
      password: string;
      brideName: string;
      groomName: string;
      eventDate?: string;
      plan: "STANDARD" | "PREMIUM";
      paymentStatus: "paid" | "pending";
      status?: "draft" | "published";
    }) => {
      if (!data.email || !data.password || !data.brideName) {
        throw new Error("Email, password, and Bride Name required");
      }
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const email = data.email.trim().toLowerCase();

    const { data: authUser, error: createErr } = await admin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: `${data.brideName} & ${data.groomName || "Groom"}`,
      },
    });

    if (createErr || !authUser.user) {
      throw new Error(createErr?.message ?? "Failed to create user account");
    }

    const userId = authUser.user.id;

    await admin.from("profiles").upsert({
      id: userId,
      email,
      full_name: `${data.brideName} & ${data.groomName || "Groom"}`,
      user_type: "INVITATION",
      onboarded_at: new Date().toISOString(),
    });

    const orgSlug = `wedding-${data.brideName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${userId.slice(0, 6)}`;
    const { data: org } = await admin
      .from("organizations")
      .insert({
        name: `${data.brideName} & ${data.groomName || "Groom"}'s Wedding`,
        slug: orgSlug,
        company_type: "invitation",
        plan: "FREE",
        created_by: userId,
      })
      .select("id")
      .single();

    if (org) {
      await admin.from("organization_members").insert({
        organization_id: org.id,
        user_id: userId,
        role: "client",
        accepted_at: new Date().toISOString(),
      });
      await admin.from("profiles").update({ current_organization_id: org.id }).eq("id", userId);
    }

    await admin.from("user_roles").insert({
      user_id: userId,
      role: "client",
    });

    const cleanBride = data.brideName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const cleanGroom = (data.groomName || "groom")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const slug = `${cleanBride}-${cleanGroom}-${Math.floor(100 + Math.random() * 900)}`;

    const { data: acc, error: accErr } = await admin
      .from("invitation_accounts")
      .insert({
        user_id: userId,
        bride_name: data.brideName.trim(),
        groom_name: (data.groomName || "").trim(),
        event_date: data.eventDate || new Date().toISOString().slice(0, 10),
        slug,
        status: data.status || "draft",
        payment_status: data.paymentStatus,
        selected_plan: data.plan,
        template_id: (await import("@/lib/builder-types")).DEFAULT_TEMPLATE.id,
        organization_id: org?.id,
      })
      .select()
      .single();

    if (accErr) throw new Error(accErr.message);

    return { ok: true, userId, invitationAccountId: acc.id };
  });

/* ─────────────────────────────────────────── 15. Growth: referrals & influencer coupons */

/**
 * Every referral in the system, for the superadmin dashboard.
 *
 * Read-only. Who EARNED (status `rewarded`, with the months granted) and who is still
 * PENDING (`pending_trial` / `converted`), plus the per-code funnel counters. The tables are
 * already superadmin-readable under RLS, but this goes through supabaseAdmin like every other
 * console query so one impersonation-safe identity check (assertSuperAdmin, which reads
 * realUserId) governs the whole console.
 */
export const adminListReferrals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const [{ data: referrals }, { data: codes }, { data: profiles }] = await Promise.all([
      admin
        .from("referrals")
        .select(
          "id, status, referrer_user_id, referee_user_id, referee_plan, referee_billing, referee_paid_amount, reward_months_referrer, converted_at, created_at",
        )
        .order("created_at", { ascending: false }),
      admin
        .from("referral_codes")
        .select(
          "id, code, user_id, is_active, clicks_count, signups_count, conversions_count, total_months_earned",
        ),
      admin.from("profiles").select("id, email, full_name"),
    ]);

    const who = new Map<string, { email: string | null; name: string | null }>();
    (profiles || []).forEach((p: any) =>
      who.set(p.id, { email: p.email ?? null, name: p.full_name ?? null }),
    );
    const codeByUser = new Map<string, any>();
    (codes || []).forEach((c: any) => codeByUser.set(c.user_id, c));

    const rows = (referrals || []).map((r: any) => ({
      id: r.id,
      status: r.status,
      referrerEmail: who.get(r.referrer_user_id)?.email ?? null,
      referrerName: who.get(r.referrer_user_id)?.name ?? null,
      referrerCode: codeByUser.get(r.referrer_user_id)?.code ?? null,
      refereeEmail: who.get(r.referee_user_id)?.email ?? null,
      refereeName: who.get(r.referee_user_id)?.name ?? null,
      refereePlan: r.referee_plan,
      refereeBilling: r.referee_billing,
      refereePaidAmount: Number(r.referee_paid_amount ?? 0),
      // Months OWED while pending, months GRANTED once rewarded — the status says which.
      months: Number(r.reward_months_referrer ?? 0),
      convertedAt: r.converted_at,
      createdAt: r.created_at,
    }));

    const byStatus = (s: string) => rows.filter((r: any) => r.status === s);
    const rewarded = byStatus("rewarded");

    return {
      rows,
      summary: {
        total: rows.length,
        pendingTrial: byStatus("pending_trial").length,
        converted: byStatus("converted").length,
        rewarded: rewarded.length,
        void: byStatus("void").length,
        // Months actually granted. Pending referrals are excluded on purpose: nothing has
        // been given away until the worker rewards them.
        monthsGranted: rewarded.reduce((n: number, r: any) => n + r.months, 0),
        monthsPending: [...byStatus("pending_trial"), ...byStatus("converted")].reduce(
          (n: number, r: any) => n + r.months,
          0,
        ),
      },
      // The funnel, per code. clicks_count moves only for links opened through /r/:code.
      codes: (codes || [])
        .map((c: any) => ({
          code: c.code,
          isActive: c.is_active,
          ownerEmail: who.get(c.user_id)?.email ?? null,
          ownerName: who.get(c.user_id)?.name ?? null,
          clicks: c.clicks_count ?? 0,
          signups: c.signups_count ?? 0,
          conversions: c.conversions_count ?? 0,
          monthsEarned: c.total_months_earned ?? 0,
        }))
        .sort((a: any, b: any) => b.conversions - a.conversions || b.clicks - a.clicks),
    };
  });

/** Every influencer coupon with its funnel, cap and redemption list. */
export const adminListInfluencerCoupons = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { describeCouponReward, redemptionsRemaining } = await import("./influencer-coupon");

    const [{ data: coupons }, { data: redemptions }, { data: profiles }] = await Promise.all([
      admin.from("influencer_coupons").select("*").order("created_at", { ascending: false }),
      admin
        .from("influencer_coupon_redemptions")
        .select(
          "id, coupon_id, redeemer_user_id, plan, billing, plan_amount_charged, discount_amount, months_granted, created_at",
        )
        .order("created_at", { ascending: false }),
      admin.from("profiles").select("id, email"),
    ]);

    const emailById = new Map<string, string | null>();
    (profiles || []).forEach((p: any) => emailById.set(p.id, p.email ?? null));

    const redeemedBy = new Map<string, any[]>();
    (redemptions || []).forEach((r: any) => {
      const list = redeemedBy.get(r.coupon_id) ?? [];
      list.push({
        id: r.id,
        email: emailById.get(r.redeemer_user_id) ?? null,
        plan: r.plan,
        billing: r.billing,
        amount: Number(r.plan_amount_charged ?? 0),
        discount: Number(r.discount_amount ?? 0),
        months: Number(r.months_granted ?? 0),
        createdAt: r.created_at,
      });
      redeemedBy.set(r.coupon_id, list);
    });

    return (coupons || []).map((c: any) => {
      const list = redeemedBy.get(c.id) ?? [];
      return {
        id: c.id,
        code: c.code,
        label: c.label,
        influencerHandle: c.influencer_handle,
        notes: c.notes,
        rewardType: c.reward_type,
        rewardMonths: c.reward_months,
        discountPercent: c.discount_percent,
        fixedPriceInr: c.fixed_price_inr,
        rewardSummary: describeCouponReward(c),
        isActive: c.is_active,
        startsAt: c.starts_at,
        endsAt: c.ends_at,
        maxRedemptions: c.max_redemptions,
        currentRedemptions: c.current_redemptions,
        remaining: redemptionsRemaining(c.max_redemptions, c.current_redemptions),
        clicks: c.clicks_count ?? 0,
        // Conversion off the shared link. Reads null until the link has been clicked at least
        // once through /r/:code — a code typed straight into the signup form has no click.
        conversionRate: c.clicks_count > 0 ? c.current_redemptions / c.clicks_count : null,
        revenue: list.reduce((n: number, r: any) => n + r.amount, 0),
        monthsGranted: list.reduce((n: number, r: any) => n + r.months, 0),
        createdAt: c.created_at,
        redemptions: list,
      };
    });
  });

/**
 * Mint an influencer coupon.
 *
 * The reward is normalised to exactly one kind here (a months coupon carries no percentage
 * and vice versa) to match the CHECK constraint the table enforces, so a malformed admin
 * form fails in this function rather than as a database error. `code` is optional — leaving
 * it blank generates a branded one from the handle.
 */
export const adminCreateInfluencerCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        code: z.string().trim().max(32).optional(),
        label: z.string().trim().min(1).max(120),
        influencerHandle: z.string().trim().max(120).optional(),
        notes: z.string().trim().max(500).optional(),
        rewardType: z.enum(["months_free", "percent_off_yearly", "fixed_price"]),
        rewardMonths: z.number().int().min(1).max(12).optional(),
        discountPercent: z.number().int().min(1).max(100).optional(),
        fixedPriceInr: z.number().int().min(0).max(10_000_000).optional(),
        maxRedemptions: z.number().int().min(1).max(1_000_000).nullable().optional(),
        startsAt: z.string().optional(),
        endsAt: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const {
      generateCouponCode,
      isValidCouponCodeFormat,
      normalizeCode,
      DEFAULT_COUPON_MONTHS,
      DEFAULT_COUPON_DISCOUNT_PCT,
    } = await import("./influencer-coupon");

    const isMonths = data.rewardType === "months_free";
    const isFixed = data.rewardType === "fixed_price";
    const isPercent = data.rewardType === "percent_off_yearly";
    if (isFixed && data.fixedPriceInr == null) {
      throw new Error("Set the final price (₹) for a fixed-price coupon.");
    }
    const row = {
      label: data.label,
      influencer_handle: data.influencerHandle || null,
      notes: data.notes || null,
      reward_type: data.rewardType,
      reward_months: isMonths ? (data.rewardMonths ?? DEFAULT_COUPON_MONTHS) : 0,
      discount_percent: isPercent ? (data.discountPercent ?? DEFAULT_COUPON_DISCOUNT_PCT) : 0,
      fixed_price_inr: isFixed ? Math.max(0, Math.round(data.fixedPriceInr as number)) : null,
      max_redemptions: data.maxRedemptions ?? null,
      starts_at: data.startsAt || null,
      ends_at: data.endsAt || null,
      created_by: context.realUserId || context.userId,
    };

    // An explicit code is used as typed; otherwise generate, branded with the handle, and
    // retry the rare collision on the UNIQUE constraint exactly as referral issuance does.
    const explicit = normalizeCode(data.code);
    if (explicit && !isValidCouponCodeFormat(explicit)) {
      throw new Error("Code must be 4–31 characters, letters/digits/hyphens only.");
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = explicit || generateCouponCode(data.influencerHandle || "RYZ");
      const { data: created, error } = await admin
        .from("influencer_coupons")
        .insert({ ...row, code })
        .select("id, code")
        .maybeSingle();
      if (!error && created) return { ok: true, id: created.id, code: created.code };
      if (error && (error as any).code === "23505") {
        if (explicit) throw new Error(`Code ${explicit} is already in use.`);
        continue;
      }
      if (error) throw new Error(error.message);
    }
    throw new Error("Could not allocate a coupon code, please retry.");
  });

/**
 * Edit a coupon: pause/resume it, retitle it, or move the cap.
 *
 * The reward itself is deliberately NOT editable. Changing "2 months free" to "20% off"
 * under a code influencers have already posted would silently change the deal for buyers
 * who saw the old terms; issue a new code instead. The cap can move, since raising or
 * lowering how many people get the SAME advertised offer is a normal campaign decision.
 */
export const adminUpdateInfluencerCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        isActive: z.boolean().optional(),
        label: z.string().trim().min(1).max(120).optional(),
        notes: z.string().trim().max(500).nullable().optional(),
        maxRedemptions: z.number().int().min(1).max(1_000_000).nullable().optional(),
        endsAt: z.string().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (data.isActive !== undefined) patch.is_active = data.isActive;
    if (data.label !== undefined) patch.label = data.label;
    if (data.notes !== undefined) patch.notes = data.notes;
    if (data.maxRedemptions !== undefined) patch.max_redemptions = data.maxRedemptions;
    if (data.endsAt !== undefined) patch.ends_at = data.endsAt;

    const { error } = await admin.from("influencer_coupons").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Delete a coupon.
 *
 * Only an UNREDEEMED coupon can be deleted. `influencer_coupon_redemptions.coupon_id` is
 * ON DELETE CASCADE, so removing a coupon that people have redeemed would silently erase the
 * ledger of who got what — the one audit trail for a granted discount. A redeemed campaign is
 * paused instead (that already exists). Checked server-side, re-reading current_redemptions so
 * a stale client count can't get past it.
 */
export const adminDeleteInfluencerCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: coupon, error: readErr } = await admin
      .from("influencer_coupons")
      .select("current_redemptions")
      .eq("id", data.id)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!coupon) throw new Error("Coupon not found.");
    if (Number(coupon.current_redemptions ?? 0) > 0) {
      throw new Error(
        "This coupon has redemptions and can't be deleted (it would erase the redemption record). Pause it instead.",
      );
    }

    const { data: deleted, error } = await admin
      .from("influencer_coupons")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!deleted || deleted.length === 0) throw new Error("Coupon not found.");
    return { ok: true };
  });

/**
 * Dry-run a coupon: what would a buyer on this plan actually get?
 *
 * Runs the REAL rules — the same `checkCouponEligibility` and `applyCouponDiscount` the
 * signup quote uses, and the same `addMonths` the grant uses — but writes nothing: no slot is
 * consumed, no redemption row, no counter moved. That makes it safe to run against a live
 * campaign mid-flight, which is the whole point: a superadmin can confirm a code works
 * without burning one of the "first 100" or pushing a real payment through Razorpay.
 *
 * It reports the eligibility answer as it stands right now. The binding decision is still
 * `redeem_influencer_coupon()` at checkout — a coupon one slot from its cap will preview as
 * fine and then legitimately refuse the second buyer of a race.
 */
export const adminPreviewInfluencerCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        couponId: z.string().uuid(),
        plan: z.enum(["creator", "studio"]),
        billing: z.enum(["monthly", "yearly"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: coupon } = await admin
      .from("influencer_coupons")
      .select("*")
      .eq("id", data.couponId)
      .maybeSingle();
    if (!coupon) throw new Error("Coupon not found");

    const { applyCouponDiscount, applyFixedPrice, checkCouponEligibility, couponMonths } =
      await import("./influencer-coupon");
    const { addMonths } = await import("./referral");
    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");

    // Price the plan exactly as the signup would, founder offer and annual discount included.
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(data.plan, data.billing, {}, offerActive, promotions);

    const eligible = checkCouponEligibility(coupon, data.billing);
    if (!eligible.ok) {
      return {
        eligible: false as const,
        reason: eligible.reason,
        planPriceBefore: pricing.finalPrice,
        planPriceAfter: pricing.finalPrice,
        discount: 0,
        months: 0,
        renewsAt: null as string | null,
      };
    }

    const months = couponMonths(coupon);
    const { price, discount } =
      coupon.reward_type === "fixed_price"
        ? applyFixedPrice(pricing.finalPrice, Number(coupon.fixed_price_inr ?? 0))
        : applyCouponDiscount(
            pricing.finalPrice,
            coupon.reward_type === "percent_off_yearly" ? coupon.discount_percent : 0,
          );
    // The term a buyer signing up today would end with — the same arithmetic
    // completeStudioSignup does, so the preview shows the real renewal date.
    const baseRenewsAt = new Date(
      Date.now() + (data.billing === "yearly" ? 365 : 30) * 86400000,
    ).toISOString();

    return {
      eligible: true as const,
      reason: null,
      planPriceBefore: pricing.finalPrice,
      planPriceAfter: price,
      discount,
      months,
      renewsAt: months > 0 ? addMonths(baseRenewsAt, months) : baseRenewsAt,
    };
  });
