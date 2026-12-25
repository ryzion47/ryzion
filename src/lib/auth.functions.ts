import { createServerFn } from "@tanstack/react-start";
import {
  requireSupabaseAuth,
  requireSupabaseAuthAllowExpired,
} from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isStudioAvailable } from "@/lib/launch";
import type { Loose } from "./db-loose";

// Create auth.functions.ts for identity RPCs

const SignUpInput = z.object({
  firstName: z.string().min(1).max(60),
  lastName: z.string().min(1).max(60),
  email: z.string().email(),
  country: z.string().min(2).max(60).optional(),
  password: z.string().min(8).max(100),
});

export const signUpUser = createServerFn({ method: "POST" })
  .validator((d: unknown) => SignUpInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { clientIpFromRequest } = await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);

    // Enforce rate limit on signups (Task H-5)
    const { enforce } = await import("@/lib/rate-limit.server");
    const hit = await enforce("signup", `ip:${ip}`);
    if (!hit.allowed) {
      throw new Error(`Too many signup attempts. Try again in ${hit.retryAfter}s.`);
    }

    // 1. Duplicate email detection
    const { data: extEmail } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", data.email.trim().toLowerCase())
      .maybeSingle();

    if (extEmail) {
      throw new Error("Email already registered");
    }

    // 2. Create auth user in Supabase
    const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: data.email.trim().toLowerCase(),
      password: data.password,
      // Do NOT auto-confirm. Self-signup must prove control of the address,
      // otherwise anyone can register an email they do not own and farm trials.
      // Invite and studio-created accounts confirm elsewhere, where the studio
      // or an emailed link already establishes control.
      email_confirm: false,
      user_metadata: {
        full_name: `${data.firstName} ${data.lastName}`,
        country: data.country || "India",
      },
    });

    if (authErr || !authUser.user) {
      throw new Error(authErr?.message ?? "Failed to create user account");
    }

    const userId = authUser.user.id;

    // 3. Upsert into profiles
    const { error: profErr } = await supabaseAdmin.from("profiles").upsert({
      id: userId,
      email: data.email.trim().toLowerCase(),
      full_name: `${data.firstName} ${data.lastName}`,
    });

    if (profErr) {
      throw new Error(profErr.message);
    }

    // 4. Log signup audit event
    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "signup_completed",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { email: data.email },
    });

    return { ok: true, userId };
  });

// Kept in step with SELECTABLE_COMPANY_TYPES in onboarding.functions and
// BUSINESS_TYPES in the welcome form. Only these three verticals have a working
// workspace; the rest are shown as "coming soon" and refused here as well,
// because a disabled <option> is a client-side check and this is not.
const SELECTABLE_BUSINESS_TYPES = ["photography", "planner", "videography"] as const;

const OnboardStudioInput = z.object({
  studioName: z.string().min(2).max(120),
  businessType: z.enum(SELECTABLE_BUSINESS_TYPES),
});

export const onboardStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => OnboardStudioInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { clientIpFromRequest } = await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);
    const { userId } = context;

    // 1. Create Studio/Organization
    //
    // FREE with a 14-day trial, not "starter". A studio that has not paid gets
    // the trial; updateSubscriptionPlan swaps the plan and clears trial_ends_at
    // once they do. "starter" normalized to CREATOR in module-access, which
    // silently handed unpaid signups a paid plan's module set.
    const { trialEndsAtFromNow, assertWithinLimit } = await import("./subscription.server");

    // FREE allows one organization. Passes on first onboarding (the user has
    // none yet) and refuses a second workspace on the same trial.
    await assertWithinLimit(userId, "organizations");

    const slug =
      data.studioName.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + userId.slice(0, 8);
    const { data: org, error: orgErr } = await supabaseAdmin
      .from("organizations")
      .insert({
        name: data.studioName.trim(),
        slug,
        company_type: data.businessType,
        created_by: userId,
        plan: "FREE",
        trial_ends_at: trialEndsAtFromNow(),
      })
      .select("id")
      .single();

    if (orgErr || !org) {
      throw new Error(orgErr?.message ?? "Failed to create studio workspace");
    }

    // 2. Create Organization Member (Owner)
    const { error: memErr } = await supabaseAdmin.from("organization_members").insert({
      organization_id: org.id,
      user_id: userId,
      role: "owner",
      accepted_at: new Date().toISOString(),
    });

    if (memErr) {
      throw new Error(memErr.message);
    }

    // 3. Update profile user_type and studio data
    const { error: profErr } = await supabaseAdmin
      .from("profiles")
      .update({
        user_type: "STUDIO",
        studio: data.studioName.trim(),
        company_type: data.businessType,
        current_organization_id: org.id,
      })
      .eq("id", userId);

    if (profErr) {
      throw new Error(profErr.message);
    }

    // 4. Assign Owner Role in user_roles
    const { error: roleErr } = await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: "admin" as any, // maps to Studio Owner
    });

    if (roleErr) {
      console.log("Role insert log: ", roleErr.message);
    }

    // 5. Log onboarding selection event
    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "onboard_studio_selected",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { studio_name: data.studioName },
    });

    return { ok: true, orgId: org.id };
  });

const OnboardInvitationInput = z.object({
  brideName: z.string().min(1).max(100),
  groomName: z.string().min(1).max(100),
  eventDate: z.string().min(5),
  slug: z.string().max(100).optional().nullable(),
  plan: z.enum(["STARTER", "PREMIUM"]).optional(),
  brideSlug: z.string().max(100).optional().nullable(),
  groomSlug: z.string().max(100).optional().nullable(),
  razorpayPaymentId: z.string().optional().nullable(),
  razorpaySignature: z.string().optional().nullable(),
  razorpayOrderId: z.string().optional().nullable(),
});

export const onboardInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => OnboardInvitationInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { clientIpFromRequest } = await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);
    const { userId } = context;

    // Verify payment if PREMIUM plan
    if (data.plan === "PREMIUM") {
      const { assertPaymentEnv } = await import("./payments-guard.server");
      const { keySecret } = assertPaymentEnv();

      if (!data.razorpaySignature || !data.razorpayOrderId || !data.razorpayPaymentId) {
        throw new Error("Missing payment details for verification");
      }
      const crypto = await import("crypto");
      const expectedSignature = crypto
        .createHmac("sha256", keySecret)
        .update(data.razorpayOrderId + "|" + data.razorpayPaymentId)
        .digest("hex");
      // Constant-time comparison — a plain !== leaks, via timing, how many bytes matched.
      {
        const _exp = Buffer.from(expectedSignature, "utf8");
        const _got = Buffer.from(String(data.razorpaySignature ?? ""), "utf8");
        if (_exp.length !== _got.length || !crypto.timingSafeEqual(_exp, _got)) {
          throw new Error("Payment signature verification failed");
        }
      }
    }

    // Resolve target slug (auto-generate if optional/blank)
    let targetSlug = data.slug ? data.slug.trim().toLowerCase() : "";
    if (!targetSlug) {
      const cleanBride = data.brideName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
      const cleanGroom = data.groomName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
      targetSlug = `${cleanBride}-${cleanGroom}`;
    }

    let isSlugTaken = true;
    let attempts = 0;
    let finalSlug = targetSlug;

    while (isSlugTaken && attempts < 10) {
      const { data: extSlug } = await supabaseAdmin
        .from("invitation_accounts")
        .select("id")
        .eq("slug", finalSlug)
        .maybeSingle();

      if (!extSlug) {
        isSlugTaken = false;
      } else {
        if (data.slug && data.slug.trim().length > 0) {
          throw new Error("This wedding URL slug is already taken. Try another name.");
        } else {
          attempts++;
          finalSlug = `${targetSlug}-${Math.floor(100 + Math.random() * 900)}`;
        }
      }
    }

    // 1. Create or update invitation account
    const { data: existing } = await supabaseAdmin
      .from("invitation_accounts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    let inviteId: string;
    if (existing) {
      inviteId = existing.id;
      const { error: inviteErr } = await supabaseAdmin
        .from("invitation_accounts")
        .update({
          bride_name: data.brideName.trim(),
          groom_name: data.groomName.trim(),
          event_date: data.eventDate,
          slug: finalSlug,
          selected_plan: data.plan === "PREMIUM" ? "PREMIUM" : "STANDARD",
          payment_status: data.plan === "PREMIUM" ? "paid" : "pending",
          builder_document:
            data.plan === "PREMIUM"
              ? { bride_slug: data.brideSlug, groom_slug: data.groomSlug }
              : {},
        })
        .eq("id", existing.id);

      if (inviteErr) {
        throw new Error(inviteErr.message);
      }
    } else {
      const { data: invite, error: inviteErr } = await supabaseAdmin
        .from("invitation_accounts")
        .insert({
          user_id: userId,
          bride_name: data.brideName.trim(),
          groom_name: data.groomName.trim(),
          event_date: data.eventDate,
          slug: finalSlug,
          status: "draft",
          selected_plan: data.plan === "PREMIUM" ? "PREMIUM" : "STANDARD",
          payment_status: data.plan === "PREMIUM" ? "paid" : "pending",
          builder_document:
            data.plan === "PREMIUM"
              ? { bride_slug: data.brideSlug, groom_slug: data.groomSlug }
              : {},
        })
        .select("id")
        .single();

      if (inviteErr || !invite) {
        throw new Error(inviteErr?.message ?? "Failed to create invitation account");
      }
      inviteId = invite.id;
    }

    // 2. Create Tenant (Organization) and Default Workspace (Organization Member)
    const { data: profile, error: profGetErr } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();

    if (profGetErr) {
      throw new Error(profGetErr.message);
    }

    let orgId = profile?.current_organization_id;

    if (!orgId) {
      const orgSlug = `wedding-${finalSlug}-${userId.slice(0, 8)}`;
      const { data: org, error: orgErr } = await supabaseAdmin
        .from("organizations")
        .insert({
          name: `${data.brideName.trim()} & ${data.groomName.trim()}'s Wedding`,
          slug: orgSlug,
          company_type: "invitation",
          plan: "FREE", // Assign Plan: FREE
          created_by: userId,
        })
        .select("id")
        .single();

      if (orgErr || !org) {
        throw new Error(orgErr?.message ?? "Failed to create organization tenant");
      }
      orgId = org.id;

      // Create Default Workspace Member
      const { error: memErr } = await supabaseAdmin.from("organization_members").insert({
        organization_id: orgId,
        user_id: userId,
        role: "client",
        accepted_at: new Date().toISOString(),
      });

      if (memErr) {
        throw new Error(memErr.message);
      }
    }

    // 3. Create Default Settings & Update Profile
    const { error: profErr } = await supabaseAdmin
      .from("profiles")
      .update({
        user_type: "INVITATION",
        current_organization_id: orgId,
        onboarded_at: new Date().toISOString(), // completes onboarding immediately
      })
      .eq("id", userId);

    if (profErr) {
      throw new Error(profErr.message);
    }

    // 4. Assign Role: Client (in user_roles)
    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId).neq("role", "superadmin");

    const { error: roleErr } = await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: "client" as any,
    });

    if (roleErr) {
      console.log("Role insert log: ", roleErr.message);
    }

    // 5. Create Default Invitation in legacy table `wedding_invites`
    const { data: legacyInvite } = await supabaseAdmin
      .from("wedding_invites")
      .select("id")
      .eq("owner_id", userId)
      .maybeSingle();

    if (!legacyInvite) {
      const { error: legacyErr } = await supabaseAdmin.from("wedding_invites").insert({
        owner_id: userId,
        couple_a: data.brideName.trim(),
        couple_b: data.groomName.trim(),
        wedding_date: data.eventDate,
        rsvp_slug: finalSlug,
        template: "marigold",
        status: "draft",
        organization_id: orgId,
      });

      if (legacyErr) {
        console.log("Legacy invite insert log: ", legacyErr.message);
      }
    }

    // 6. Log audit log
    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "onboard_invitation_selected",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { slug: data.slug },
    });

    return { ok: true, invitationAccountId: inviteId };
  });

export const inviteEmployee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ email: z.string().email(), role: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // Fetch the active organization of the inviter
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!profile?.current_organization_id) {
      throw new Error("You must belong to an organization to invite users");
    }

    // Seats are capped by plan. Counted against organization_members, so a
    // pending invite that has already created a member row counts too.
    const { assertWithinLimit } = await import("./subscription.server");
    await assertWithinLimit(userId, "team_members");

    // Verify the inviter is owner or admin in organization_members
    const { data: membership } = await supabaseAdmin
      .from("organization_members")
      .select("role")
      .eq("organization_id", profile.current_organization_id)
      .eq("user_id", userId)
      .single();

    if (!membership || !["owner", "admin"].includes(membership.role)) {
      throw new Error("Only organization owners and admins can invite team members");
    }

    // Enforce subscription plan team member limits
    const { resolveUserPermissions } = await import("./permissions");
    const permissions = await resolveUserPermissions(userId);
    const limit = permissions.maxTeamMembers;

    if (limit !== Infinity) {
      const { count: memberCount, error: countMemErr } = await supabaseAdmin
        .from("organization_members")
        .select("*", { count: "exact", head: true })
        .eq("organization_id", profile.current_organization_id);

      if (countMemErr) throw countMemErr;

      const { count: inviteCount, error: countInvErr } = await supabaseAdmin
        .from("org_invitations")
        .select("*", { count: "exact", head: true })
        .eq("organization_id", profile.current_organization_id)
        .is("accepted_at", null);

      if (countInvErr) throw countInvErr;

      const totalMembers = (memberCount || 0) + (inviteCount || 0);

      if (totalMembers >= limit) {
        throw new Error(
          `Team member limit reached for plan "${((permissions as any).tier || "current").toUpperCase()}". ` +
            `Your plan allows up to ${limit} members. Please upgrade your subscription.`,
        );
      }
    }

    // Generate secure registration token
    const token = crypto.randomUUID();

    const { error: inviteErr } = await supabaseAdmin.from("org_invitations").insert({
      email: data.email.trim().toLowerCase(),
      organization_id: profile.current_organization_id,
      role: data.role as any,
      token,
      invited_by: userId,
    });

    if (inviteErr) {
      throw new Error(inviteErr.message);
    }

    return { ok: true, token };
  });

export const acceptEmployeeInvite = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string(),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      phone: z.string().min(5),
      password: z.string().min(8),
    }).parse,
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { clientIpFromRequest } = await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);

    // Find valid invitation
    const { data: invite, error: findErr } = await supabaseAdmin
      .from("org_invitations")
      .select("*, organizations:organization_id(name)")
      .eq("token", data.token)
      .is("accepted_at", null)
      .single();

    if (findErr || !invite) {
      throw new Error("Invalid or expired invitation token");
    }

    // Create user with verified email since they accepted invitation email link
    const { data: authUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: invite.email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: `${data.firstName} ${data.lastName}`,
        phone: data.phone,
      },
    });

    if (createErr || !authUser.user) {
      throw new Error(createErr?.message ?? "Failed to register user");
    }

    const userId = authUser.user.id;

    // Insert into organization members
    const { error: memErr } = await supabaseAdmin.from("organization_members").insert({
      organization_id: invite.organization_id,
      user_id: userId,
      role: invite.role as any,
      accepted_at: new Date().toISOString(),
    });

    if (memErr) {
      throw memErr;
    }

    // Insert into profiles
    const { error: profErr } = await supabaseAdmin.from("profiles").insert({
      id: userId,
      email: invite.email,
      full_name: `${data.firstName} ${data.lastName}`,
      studio: invite.organizations?.name || "Studio",
      current_organization_id: invite.organization_id,
      onboarded_at: new Date().toISOString(),
    } as any);

    if (profErr) {
      // Profile trigger handle_new_user might have run already; update it instead
      await supabaseAdmin
        .from("profiles")
        .update({
          full_name: `${data.firstName} ${data.lastName}`,
          studio: invite.organizations?.name || "Studio",
          current_organization_id: invite.organization_id,
          onboarded_at: new Date().toISOString(),
        } as any)
        .eq("id", userId);
    }

    // Assign appropriate user role
    const mapping: Record<string, string> = {
      owner: "admin",
      admin: "admin",
      manager: "staff",
      employee: "staff",
      photographer: "photographer",
      editor: "vendor",
      client: "client",
      guest: "client",
    };
    const appRole = mapping[invite.role] || "staff";

    await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: appRole as any,
    });

    // Mark invitation accepted
    await supabaseAdmin
      .from("org_invitations")
      .update({ accepted_at: new Date().toISOString() })
      .eq("id", invite.id);

    // Audit log
    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "invite_accepted",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { email: invite.email, organization_id: invite.organization_id },
    });

    return { ok: true, userId };
  });

export const listSessions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase
      .from("user_sessions")
      .select("*")
      .eq("user_id", userId)
      .eq("revoked", false)
      .order("last_activity", { ascending: false });
    return data ?? [];
  });

export const revokeSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ sessionId: z.string() }).parse)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await supabase
      .from("user_sessions")
      .update({ revoked: true })
      .eq("session_id", data.sessionId)
      .eq("user_id", userId);
    return { ok: true };
  });

export const logoutAllDevices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await supabase.from("user_sessions").update({ revoked: true }).eq("user_id", userId);
    return { ok: true };
  });

export const adminGetDashboardData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const isSuperadmin = (roles ?? []).some((r: any) => r.role === "superadmin");
    if (!isSuperadmin) {
      throw new Error("Forbidden: Superadmin access required");
    }

    const [{ data: activeSessions }, { data: recentAudits }, { data: totalUsers }] =
      await Promise.all([
        supabase
          .from("user_sessions")
          .select("*", { count: "exact" })
          .eq("revoked", false)
          .limit(200),
        supabase
          .from("audit_events")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50),
        supabase.from("profiles").select("*", { count: "exact" }),
      ]);

    return {
      activeSessions: activeSessions ?? [],
      recentAudits: recentAudits ?? [],
      totalUsersCount: totalUsers?.length ?? 0,
    };
  });

export const listClients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    // A client's current_organization_id is the studio's own org, so without this
    // a signed-in client could list every other client in the studio.
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!profile?.current_organization_id) {
      return [];
    }

    const orgId = profile.current_organization_id;

    const { data: members, error } = await supabaseAdmin
      .from("organization_members")
      .select("user_id, role")
      .eq("organization_id", orgId)
      .eq("role", "client");

    if (error) throw new Error(error.message);

    const userIds = (members ?? []).map((m: any) => m.user_id);
    const { data: profiles, error: profErr } =
      userIds.length > 0
        ? await supabaseAdmin
            .from("profiles")
            .select("id, email, full_name, created_at")
            .in("id", userIds)
        : { data: [], error: null };

    if (profErr) throw new Error(profErr.message);

    const profilesMap = new Map<string, any>();
    (profiles ?? []).forEach((p: any) => {
      profilesMap.set(p.id, p);
    });

    // Fetch leads details linked to clients
    const { data: leads } = await (supabaseAdmin as any)
      .from("crm_leads")
      .select(
        "id, client_user_id, wedding_date, is_features_unlocked, is_album_submitted, couple_name",
      )
      .eq("organization_id", orgId);

    // Fetch projects
    const { data: projects } = await supabaseAdmin
      .from("projects")
      .select("id, name")
      .eq("organization_id", orgId);

    // Fetch albums
    const { data: albums } = await supabaseAdmin.from("gallery_albums").select("id, project_id");

    const albumToProject = new Map<string, string>();
    (albums ?? []).forEach((a: any) => {
      albumToProject.set(a.id, a.project_id);
    });

    // Fetch total images
    const { data: allImages } = await supabaseAdmin
      .from("storage_assets")
      .select("id, album_id, starred")
      .eq("organization_id", orgId);

    const leadsMap = new Map<string, any>();
    (leads ?? []).forEach((l: any) => {
      if (l.client_user_id) {
        leadsMap.set(l.client_user_id, l);
      }
    });

    // What each client has actually paid against their signed proposal. The badge used to read
    // the "features unlocked" flag, so a client who paid only the advance showed "Paid" with
    // ₹56,000 still due (QA 25 Dec, ISSUE-052).
    const { proposalPaymentState } = await import("./project-plan");
    const { data: signed } = await (supabaseAdmin as Loose)
      .from("crm_proposals")
      .select("lead_id, version, total_amount, milestones")
      .eq("organization_id", orgId)
      .eq("status", "accepted");
    const paymentByLead = new Map<string, ReturnType<typeof proposalPaymentState>>();
    const latestVersion = new Map<string, number>();
    for (const p of signed ?? []) {
      if ((latestVersion.get(p.lead_id) ?? 0) > (p.version ?? 1)) continue;
      latestVersion.set(p.lead_id, p.version ?? 1);
      paymentByLead.set(p.lead_id, proposalPaymentState(p));
    }

    return (members ?? []).map((m: any) => {
      const clientLead = leadsMap.get(m.user_id);
      const prof = profilesMap.get(m.user_id);

      // Match project
      const cName = clientLead?.couple_name || prof?.full_name || "";
      const proj = (projects ?? []).find(
        (p: any) =>
          p.name.toLowerCase() === cName.toLowerCase() ||
          p.name.toLowerCase().includes(cName.toLowerCase()) ||
          cName.toLowerCase().includes(p.name.toLowerCase()),
      );

      let albumSelectedCount = 0;
      let albumTotalCount = 0;

      if (proj) {
        const projAlbums = (albums ?? [])
          .filter((a: any) => a.project_id === proj.id)
          .map((a: any) => a.id);
        const projAssets = (allImages ?? []).filter(
          (img: any) => img.album_id && projAlbums.includes(img.album_id),
        );
        albumSelectedCount = projAssets.filter((img: any) => img.starred).length;
        albumTotalCount = projAssets.length;
      }

      return {
        id: m.user_id,
        email: prof?.email,
        fullName: prof?.full_name,
        createdAt: prof?.created_at,
        leadId: clientLead?.id ?? null,
        weddingDate: clientLead?.wedding_date ?? null,
        isFeaturesUnlocked: clientLead?.is_features_unlocked ?? false,
        payment: clientLead?.id ? (paymentByLead.get(clientLead.id) ?? null) : null,
        isAlbumSubmitted: clientLead?.is_album_submitted ?? false,
        albumSelectedCount,
        albumTotalCount,
      };
    });
  });

export const setClientPaymentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        clientId: z.string().uuid(),
        isPaid: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);

    // Verify caller owns the organization of the client
    const { data: callerProfile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!callerProfile?.current_organization_id) {
      throw new Error("Unauthorized: Caller has no organization.");
    }
    const orgId = callerProfile.current_organization_id;

    // Prove the target client belongs to the caller's organization before any write. The
    // invitation_accounts update below is keyed only on user_id (that table has no org column),
    // so without this gate a caller could mark ANY user's invitation as paid by passing their id.
    const { data: clientLead } = await (supabaseAdmin as any)
      .from("crm_leads")
      .select("id")
      .eq("client_user_id", data.clientId)
      .eq("organization_id", orgId)
      .maybeSingle();

    if (!clientLead) {
      throw new Error("Forbidden — this client is not part of your organization.");
    }

    // Update crm_leads linked to this client
    const { error } = await (supabaseAdmin as any)
      .from("crm_leads")
      .update({ is_features_unlocked: data.isPaid })
      .eq("client_user_id", data.clientId)
      .eq("organization_id", orgId);

    if (error) {
      throw new Error(`Failed to update payment status: ${error.message}`);
    }

    // Also update invitation_accounts payment status to Paid or Pending. Safe now that the
    // clientId has been proven to belong to the caller's org above.
    const { error: inviteErr } = await supabaseAdmin
      .from("invitation_accounts")
      .update({ payment_status: data.isPaid ? "paid" : "pending" })
      .eq("user_id", data.clientId);

    if (inviteErr) {
      console.error("Failed to update invitation_accounts payment status:", inviteErr.message);
    }

    return { ok: true };
  });

export const deleteClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { assertNotClientRole, assertStaffCanMutate } = await import("./staff-guard.server");
    await assertNotClientRole(userId);
    await assertStaffCanMutate(userId, "delete this client");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!profile?.current_organization_id) {
      throw new Error("Unauthorized");
    }
    const orgId = profile.current_organization_id;

    // Deleting your own account through the client-management path is never intended.
    if (data.id === userId) {
      throw new Error("You cannot delete your own account here.");
    }

    // CRITICAL: the deletes below (user_roles, profiles, auth user) run under the service role
    // and bypass RLS, so the caller-supplied id MUST first be proven to belong to the caller's
    // organization. Without this, any owner/admin of any studio could delete ANY account on the
    // platform by passing its user id — the org filter used to guard only the membership row.
    const { data: membership } = await supabaseAdmin
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", orgId)
      .eq("user_id", data.id)
      .maybeSingle();

    if (!membership) {
      throw new Error("Forbidden — this user is not a member of your organization.");
    }

    // Never allow a tenant to delete a superadmin, even one that somehow shares their org.
    const { data: targetRoles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", data.id);
    if ((targetRoles ?? []).some((r: { role: string }) => r.role === "superadmin")) {
      throw new Error("Forbidden — this account cannot be deleted.");
    }

    await supabaseAdmin
      .from("organization_members")
      .delete()
      .eq("organization_id", orgId)
      .eq("user_id", data.id);

    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.id);

    await supabaseAdmin.from("profiles").delete().eq("id", data.id);

    await supabaseAdmin.auth.admin.deleteUser(data.id);

    return { ok: true };
  });

export const createClientUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { email: string; password?: string; fullName: string }) => d)
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId } = context;

    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);

    const { resolveUserPermissions } = await import("./permissions");
    const permissions = await resolveUserPermissions(userId);
    if (!permissions.canUseClientPortal) {
      throw new Error("Forbidden — Client Portal is not available on your plan. Please upgrade.");
    }

    const { assertWithinLimit } = await import("./subscription.server");
    await assertWithinLimit(userId, "clients");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!profile?.current_organization_id) {
      throw new Error("No active organization found");
    }

    const email = data.email.trim().toLowerCase();
    const { data: existing } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (existing) {
      throw new Error("User email is already registered");
    }

    // Math.random() is not a CSPRNG and this is a real account credential.
    const { randomBytes } = await import("node:crypto");
    const pwd = data.password || "Client@" + randomBytes(12).toString("base64url").slice(0, 16);

    const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: pwd,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
    });

    if (authErr || !authUser.user) {
      throw new Error(authErr?.message ?? "Failed to create client user");
    }

    const newUid = authUser.user.id;

    const { error: profErr } = await (supabaseAdmin as any).from("profiles").upsert({
      id: newUid,
      email,
      full_name: data.fullName,
      current_organization_id: profile.current_organization_id,
      user_type: "INVITATION",
    });

    if (profErr) {
      await supabaseAdmin.auth.admin.deleteUser(newUid);
      throw new Error(profErr.message);
    }

    await supabaseAdmin.from("user_roles").insert({
      user_id: newUid,
      role: "client" as any,
    });

    await supabaseAdmin.from("organization_members").insert({
      organization_id: profile.current_organization_id,
      user_id: newUid,
      role: "client",
      accepted_at: new Date().toISOString(),
    });

    return {
      id: newUid,
      email,
      fullName: data.fullName,
      tempPassword: data.password ? undefined : pwd,
    };
  });

export const getRequestHost = createServerFn({ method: "GET" }).handler(async () => {
  const { getRequest } = await import("@tanstack/react-start/server");
  const req = getRequest();
  const hostHeader = req.headers.get("host") || "";
  return hostHeader.split(":")[0];
});

/**
 * Is this profile a real, finished account — or just the shell left behind by
 * an email verification?
 *
 * handle_new_user() inserts a profiles row inside the auth.users INSERT, and
 * /signup now creates that auth user the moment the visitor asks for an email
 * verification code — before any password, payment or workspace exists. So
 * "a profiles row exists for this email" no longer means "this email is
 * taken"; it usually means someone started a signup. Only a claimed account —
 * onboarded, in an organization, or typed — blocks a new signup.
 *
 * Getting this wrong in either direction is expensive: too strict and nobody
 * who ever abandoned a signup can ever sign up again; too loose and a paid
 * signup silently overwrites a live account.
 */
function isClaimedProfile(
  profile: {
    user_type?: string | null;
    onboarded_at?: string | null;
    current_organization_id?: string | null;
  } | null,
): boolean {
  if (!profile) return false;
  return Boolean(profile.user_type || profile.onboarded_at || profile.current_organization_id);
}

/**
 * Google sign-in on the LOGIN page: does this person actually have a Ryzion OS account?
 *
 * signInWithIdToken creates an auth user (and, via handle_new_user, a bare profiles row) for
 * any Google address it hasn't seen — but the login page shows no consent notice. So when the
 * account isn't a real one, the login page signs the person out and sends them to /signup,
 * where Google signup asks for consent first.
 *
 * "Real" = claimed (see isClaimedProfile), in an organization, or holding any non-Google
 * identity (an unfinished email/password signup that just linked Google). Read-only.
 * AllowExpired: an existing customer whose trial lapsed must still be recognised here.
 */
export const resolveGoogleLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuthAllowExpired])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: profile }, { count: memberships }, { data: authUser }] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("user_type, onboarded_at, current_organization_id")
        .eq("id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("organization_members")
        .select("user_id", { count: "exact", head: true })
        .eq("user_id", userId),
      supabaseAdmin.auth.admin.getUserById(userId),
    ]);

    if (isClaimedProfile(profile) || (memberships ?? 0) > 0) return { hasAccount: true };

    const providers = (authUser?.user?.identities ?? []).map((i) => i.provider);
    const googleOnly = providers.length > 0 && providers.every((p) => p === "google");
    return { hasAccount: !googleOnly };
  });

/**
 * Pre-flight for the /signup email verification step: may we send a code to
 * this address, or does it already belong to somebody?
 *
 * Deliberately says nothing beyond yes/no — this endpoint is unauthenticated,
 * so it must not become an oracle for which emails hold which kind of account.
 */
export const checkSignupEmailAvailable = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ email: z.string().email() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { enforce, clientIpFromRequest, normalizeEmail } =
      await import("@/lib/rate-limit.server");

    const ip = clientIpFromRequest(getRequest());
    const email = normalizeEmail(data.email);

    // Fast parallel execution: rate limit check + profile availability in 1 roundtrip
    const [ipHit, emailHit, { data: profile }] = await Promise.all([
      enforce("signup", `ip:${ip}`),
      email ? enforce("signup", `email:${email}`) : Promise.resolve(null),
      supabaseAdmin
        .from("profiles")
        .select("id, user_type, onboarded_at, current_organization_id")
        .eq("email", email)
        .maybeSingle(),
    ]);

    const blocked = !ipHit.allowed || (emailHit && !emailHit.allowed);
    if (blocked) {
      const worst =
        emailHit && !emailHit.allowed && emailHit.retryAfter > ipHit.retryAfter ? emailHit : ipHit;
      return {
        allowed: false,
        available: false,
        message: `Too many signup attempts. Please try again in ${worst.retryAfter}s.`,
      };
    }

    return { allowed: true, available: !isClaimedProfile(profile) };
  });

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * What a typed signup code is worth, decided entirely on the server.
 *
 * One code field, THREE resolvers, tried in order: a promotions-table coupon (resolved by
 * resolvePromotion before this is called, and passed in as `couponApplied`), then a
 * superadmin-issued influencer coupon, then a user's referral code. Each applies to the PLAN
 * price only — extra storage is added by the caller AFTER this returns, at full price, and is
 * never reduced by any of them.
 *
 * This is the QUOTE side. It deliberately does not consume one of an influencer coupon's
 * limited redemptions: an abandoned checkout must not burn a slot out of "first 100
 * customers". completeStudioSignup redeems for real, after the payment signature verifies.
 *
 * Shared by createStudioSignupOrder (what the customer is charged) and previewSignupCode
 * (what the form shows them beforehand), so a quoted discount and a charged one cannot drift.
 */
async function resolveSignupCode(
  admin: any,
  args: {
    code: string | undefined;
    billing: string;
    planPayable: number;
    couponApplied: boolean;
    userId: string;
  },
) {
  let planPrice = args.planPayable;
  let referralMonths = 0;
  let referralApplied = false;

  const { quoteInfluencerCoupon } = await import("./influencer-coupon.functions");
  const influencerQuote =
    args.code && !args.couponApplied
      ? await quoteInfluencerCoupon(admin, {
          code: args.code,
          billing: args.billing,
          planPayable: args.planPayable,
        })
      : null;
  if (influencerQuote?.applied) {
    planPrice = influencerQuote.planPrice;
  }

  // A code that IS an influencer coupon but is exhausted, expired or monthly-only stops
  // here rather than falling through — it is not somebody's referral code.
  const isInfluencerCode = !!influencerQuote?.couponId;

  // Referral code — only if the code was neither kind of coupon. A valid one, owned by
  // someone other than this new user, grants the referee FREE MONTHS on an annual plan
  // (there is no longer a discount): the referee pays full price and gets extra time. The
  // months are applied at completion by extending renews_at; planPrice is left untouched.
  if (args.code && !args.couponApplied && !isInfluencerCode) {
    const { resolveReferralCode } = await import("./referral.functions");
    const { isSelfReferral, refereeMonths } = await import("./referral");
    const ref = await resolveReferralCode(admin, args.code);
    if (ref && !isSelfReferral(ref.referrerId, args.userId)) {
      referralMonths = refereeMonths(args.billing); // 2 on annual, 0 on monthly
      referralApplied = referralMonths > 0;
    }
  }

  return { planPrice, referralMonths, referralApplied, influencerQuote };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const CreateStudioOrderInput = z.object({
  plan: z.enum(["CREATOR", "STUDIO"]),
  billing: z.enum(["monthly", "yearly"]),
  email: z.string().email(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  studioName: z.string().min(1),
  password: z.string().min(8),
  storage: z.string().optional(),
  // Business type, collected in the signup form now that onboarding is folded in. Optional
  // for backward compatibility — an older client that doesn't send it defaults to photography
  // at completion. Constrained to the verticals that actually have a working workspace.
  businessType: z.enum(SELECTABLE_BUSINESS_TYPES).optional(),
  // Optional referral / promo code. The discount it grants is decided by the server
  // (resolvePromotion against the promotions table), never by the client — the code is
  // just a lookup key. Shared by createStudioSignupOrder and completeStudioSignup via
  // `signupData`, so both the charged amount and the recorded amount use the same code.
  couponCode: z.string().trim().max(64).optional(),
});

export const createStudioSignupOrder = createServerFn({ method: "POST" })
  // Authenticated, because /signup now proves control of the email with a code
  // BEFORE anything is charged: by the time an order is created the visitor is
  // signed in as the freshly verified user. Expired-trial users are let through
  // — paying is exactly how they stop being locked out.
  .middleware([requireSupabaseAuthAllowExpired])
  .validator((d: unknown) => CreateStudioOrderInput.parse(d))
  .handler(async ({ data, context }) => {
    // Phased launch: Studio is not purchasable until its launch moment. Guard the
    // order server-side so a crafted request can't check out early.
    if (data.plan === "STUDIO" && !isStudioAvailable()) {
      throw new Error("The Studio plan is not on sale yet.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. The order must be for the caller's own verified address, and that
    //    account must not already be a finished one.
    const { data: caller } = await supabaseAdmin
      .from("profiles")
      .select("id, email, user_type, onboarded_at, current_organization_id")
      .eq("id", context.userId)
      .maybeSingle();

    if (!caller || caller.email?.toLowerCase() !== data.email.trim().toLowerCase()) {
      throw new Error("Verify this email address before continuing.");
    }

    if (isClaimedProfile(caller)) {
      throw new Error("Email already registered");
    }

    // 2. Resolve pricing using the resolved price function
    const planId = data.plan.toLowerCase(); // creator or studio
    const billingPeriod = data.billing; // monthly or yearly

    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    // Get Founding Member price if active. offerActive and promotions come from the
    // DB so this charges exactly what the pricing page quoted.
    const { promotions, offerActive } = await fetchPricingContext();
    // Thread the referral/promo code so a coupon-type promotion (matched by code in
    // resolvePromotion) can discount the charge. Empty context still applies the founder
    // offer, which needs no code. The discount is the server's decision, not the client's.
    const couponCtx = data.couponCode ? { couponCode: data.couponCode } : {};
    const pricing = resolvePromotion(planId, billingPeriod, couponCtx, offerActive, promotions);
    // Whether the typed code actually matched an active coupon — the UI shows "applied" vs
    // "invalid/expired". A non-matching code silently yields no discount.
    const couponApplied = !!data.couponCode && pricing.promotionApplied?.type === "coupon";

    // One helper decides what the typed code is worth, and BOTH the preview the signup form
    // shows and the order this function charges go through it — so the two can never
    // disagree about the discount.
    const codeOutcome = await resolveSignupCode(supabaseAdmin, {
      code: data.couponCode,
      billing: billingPeriod,
      planPayable: pricing.finalPrice,
      couponApplied,
      userId: context.userId,
    });
    let amount = codeOutcome.planPrice;
    const { referralMonths, referralApplied, influencerQuote } = codeOutcome;

    // Resolve extra storage price
    if (data.storage) {
      const { STORAGE_TIERS, storageChargePrice } = await import("./pricing.config");
      const storageOpt = STORAGE_TIERS.find((s) => s.id === data.storage);
      if (storageOpt && storageOpt.priceMonthly > 0) {
        amount += storageChargePrice(storageOpt.priceMonthly, billingPeriod);
      }
    }

    // 3. Assert payment environment and get keys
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
          receipt: `reg_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`,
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

    return {
      razorpayOrderId,
      amount,
      razorpayKeyId: keyId,
      // For the signup UI: whether the code was accepted (either kind) and the ₹ off.
      couponApplied,
      couponDiscount: couponApplied ? Math.max(0, pricing.originalPrice - pricing.finalPrice) : 0,
      // Referral now grants the referee FREE MONTHS (annual only), not a discount — the amount
      // charged is unchanged. `referralMonths` is added to their subscription at completion.
      referralApplied,
      referralMonths,
      // Influencer coupon. `influencerMonths` is the free time a months_free code will grant
      // at completion — it changes nothing about today's total, so the UI shows it as a
      // benefit rather than a discount. `influencerReason` says why a known code was refused
      // ("cap_reached", "expired", "yearly_only") so the form can explain itself.
      influencerApplied: !!influencerQuote?.applied,
      influencerDiscount: influencerQuote?.discount ?? 0,
      influencerMonths: influencerQuote?.months ?? 0,
      influencerLabel: influencerQuote?.label ?? null,
      influencerReason: influencerQuote?.reason ?? null,
      codeApplied: couponApplied || referralApplied || !!influencerQuote?.applied,
    };
  });

/**
 * "Is my code any good?" — priced by the server, without creating an order.
 *
 * PUBLIC on purpose: an influencer's code is a public marketing asset (posted on Instagram,
 * shared via /r/:code), and a visitor must be able to see its value the moment they type it —
 * before verifying email, before signing in — or the incentive to continue is gone. It
 * consumes no redemption and creates nothing; it just runs the same resolveSignupCode the
 * charge runs, so the previewed number matches what will be charged. The rejection text never
 * distinguishes an unknown code from a typo, so this is not a useful oracle for enumerating
 * codes, and the authoritative eligibility/cap check still happens at redemption.
 *
 * No session means no user id, so the self-referral guard can't fire here — which is correct:
 * the visitor has no account yet, so they cannot be referring themselves. completeStudioSignup
 * re-runs the guard with the real user id before anyone is credited.
 */
export const previewSignupCode = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        plan: z.enum(["CREATOR", "STUDIO"]),
        billing: z.enum(["monthly", "yearly"]),
        code: z.string().trim().min(1).max(64),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    // Public, unauthenticated endpoint — light IP rate limit so a shared code cannot be
    // brute-forced and the pricing path cannot be hammered. Checked before any DB work; a
    // block returns a non-applied result and consumes nothing.
    const { getRequest } = await import("@tanstack/react-start/server");
    const { enforce, clientIpFromRequest } = await import("@/lib/rate-limit.server");
    const gate = await enforce("signup", `preview:${clientIpFromRequest(getRequest())}`);
    if (!gate.allowed) {
      return {
        applied: false,
        planPrice: 0,
        discount: 0,
        months: 0,
        kind: null,
        label: null,
        reason: "rate_limited",
      };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const planId = data.plan.toLowerCase();

    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(
      planId,
      data.billing,
      { couponCode: data.code },
      offerActive,
      promotions,
    );
    const couponApplied = pricing.promotionApplied?.type === "coupon";

    const outcome = await resolveSignupCode(supabaseAdmin, {
      code: data.code,
      billing: data.billing,
      planPayable: pricing.finalPrice,
      couponApplied,
      // No authenticated user at preview time; "" never matches a referrer, so the
      // self-referral guard is a no-op here and fires for real at completion.
      userId: "",
    });

    const couponDiscount = couponApplied
      ? Math.max(0, pricing.originalPrice - pricing.finalPrice)
      : 0;
    const applied = couponApplied || outcome.referralApplied || !!outcome.influencerQuote?.applied;

    return {
      applied,
      // The plan price after the code. Storage is quoted separately and never discounted.
      planPrice: outcome.planPrice,
      // Referral no longer discounts, so only a coupon or influencer-percent code moves this.
      discount: couponDiscount + (outcome.influencerQuote?.discount ?? 0),
      // Free months granted at completion — a months_free influencer coupon OR a referral
      // (referee's 2 months on an annual plan). Costs nothing today, shown as a benefit.
      months: (outcome.influencerQuote?.months ?? 0) + outcome.referralMonths,
      kind: couponApplied
        ? ("coupon" as const)
        : outcome.influencerQuote?.applied
          ? ("influencer" as const)
          : outcome.referralApplied
            ? ("referral" as const)
            : null,
      label: outcome.influencerQuote?.label ?? null,
      // Why a KNOWN influencer coupon was refused — "cap_reached", "expired", "yearly_only",
      // "inactive". Null for a code that simply isn't one.
      reason: outcome.influencerQuote?.reason ?? null,
    };
  });

const CompleteStudioSignupInput = z.object({
  orderId: z.string(),
  razorpayPaymentId: z.string(),
  razorpaySignature: z.string(),
  signupData: CreateStudioOrderInput,
});

export const completeStudioSignup = createServerFn({ method: "POST" })
  // See createStudioSignupOrder: the caller is the email-verified user this
  // workspace is being built for, not an anonymous browser.
  .middleware([requireSupabaseAuthAllowExpired])
  .validator((d: unknown) => CompleteStudioSignupInput.parse(d))
  .handler(async ({ data, context }) => {
    // Phased launch: Studio can't be completed before its launch moment either.
    if (data.signupData.plan === "STUDIO" && !isStudioAvailable()) {
      throw new Error("The Studio plan is not on sale yet.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { clientIpFromRequest } = await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);
    const { signupData } = data;

    // 1. Verify Razorpay signature — signature is ALWAYS required (no dev bypass)
    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keySecret } = assertPaymentEnv();

    if (!data.razorpaySignature) {
      throw new Error("Missing payment signature for verification");
    }
    const crypto = await import("crypto");
    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(data.orderId + "|" + data.razorpayPaymentId)
      .digest("hex");
    // Constant-time comparison — a plain !== leaks, via timing, how many bytes matched.
    {
      const _exp = Buffer.from(expectedSignature, "utf8");
      const _got = Buffer.from(String(data.razorpaySignature ?? ""), "utf8");
      if (_exp.length !== _got.length || !crypto.timingSafeEqual(_exp, _got)) {
        throw new Error("Payment signature verification failed");
      }
    }

    // 2. The account already exists: /signup created it when the visitor proved
    //    control of the address with an emailed code, and it has been sitting
    //    there unclaimed — no password, no organization — ever since. So this
    //    step claims that user rather than creating a second one, which would
    //    fail on the unique email anyway. It must still be the caller's own
    //    address, and it must not already be a finished account (the duplicate
    //    race this check has always guarded).
    const userId = context.userId;

    const { data: caller } = await supabaseAdmin
      .from("profiles")
      .select("id, email, user_type, onboarded_at, current_organization_id")
      .eq("id", userId)
      .maybeSingle();

    if (!caller || caller.email?.toLowerCase() !== signupData.email.trim().toLowerCase()) {
      throw new Error("Verify this email address before continuing.");
    }

    if (isClaimedProfile(caller)) {
      throw new Error("Email already registered during payment window");
    }

    // 3. Set the password the visitor chose, and confirm the address.
    //    verifyOtp already confirmed it; email_confirm is set again so this
    //    holds even if the session came from some other confirmed path.
    const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: signupData.password,
      email_confirm: true,
      user_metadata: {
        full_name: `${signupData.firstName} ${signupData.lastName}`,
        country: "India",
      },
    });

    if (authErr) {
      throw new Error(authErr.message ?? "Failed to finish creating the account");
    }

    // 4. Create Profile
    const { error: profErr } = await supabaseAdmin.from("profiles").upsert({
      id: userId,
      email: signupData.email.trim().toLowerCase(),
      full_name: `${signupData.firstName} ${signupData.lastName}`,
      user_type: "STUDIO",
      studio: signupData.studioName.trim(),
      company_type: signupData.businessType ?? "photography",
    });

    // No longer deletes the user on failure. This code used to own the account
    // — it had just created it — so throwing it away was a clean rollback. Now
    // the account predates this call: the customer verified their email, and by
    // this line they have also paid. Deleting it would log them out of an
    // identity they proved and leave the payment attached to nothing. Failing
    // loudly leaves an unclaimed profile that a retry, or support, can finish.
    if (profErr) {
      throw new Error(profErr.message);
    }

    // 5. Create Studio/Organization
    const slug =
      signupData.studioName.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + userId.slice(0, 8);

    const { data: org, error: orgErr } = await supabaseAdmin
      .from("organizations")
      .insert({
        name: signupData.studioName.trim(),
        slug,
        company_type: signupData.businessType ?? "photography",
        created_by: userId,
        plan: signupData.plan.toUpperCase(),
        settings: {
          is_paid: true,
        },
      })
      .select("id")
      .single();

    // Same reasoning as the profile failure above, plus one extra step: step 4
    // stamped user_type on the profile, which is one of the things that marks
    // an account as claimed. Left set with no organization behind it, it would
    // make every later attempt bounce off the duplicate check at step 2. So put
    // the profile back to unclaimed rather than deleting the person.
    if (orgErr || !org) {
      await supabaseAdmin
        .from("profiles")
        .update({ user_type: null, studio: null, company_type: null })
        .eq("id", userId);
      throw new Error(orgErr?.message ?? "Failed to create studio workspace");
    }

    // Update profile with org link
    await supabaseAdmin
      .from("profiles")
      .update({ current_organization_id: org.id })
      .eq("id", userId);

    // 6. Create Organization Member (Owner)
    await supabaseAdmin.from("organization_members").insert({
      organization_id: org.id,
      user_id: userId,
      role: "owner",
      accepted_at: new Date().toISOString(),
    });

    // 7. Assign Owner Role in user_roles
    await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: "admin" as any,
    });

    // Declared here rather than below: the storage block reads it, and leaving the
    // declaration further down put line ~1186 in the temporal dead zone, throwing
    // "Cannot access 'billingPeriod' before initialization" — after the customer
    // had already paid.
    const billingPeriod = signupData.billing;

    // Included storage is per-plan and DB-driven (plans.storage_included_gb, admin-editable),
    // falling back to INCLUDED_STORAGE_GB if the plan row is missing. Add-ons stack on top.
    const { INCLUDED_STORAGE_GB, resolveSelfServeStorage } = await import("./pricing.config");
    const { data: planRow } = await supabaseAdmin
      .from("plans")
      .select("storage_included_gb")
      .eq("code", signupData.plan.toUpperCase())
      .maybeSingle();
    const includedFromDb = Number(planRow?.storage_included_gb);
    let totalStorageGb =
      includedFromDb > 0
        ? includedFromDb
        : (INCLUDED_STORAGE_GB[signupData.plan.toLowerCase()] ?? 100);
    let storagePrice = 0;
    let storageAddonGb = 0;
    if (signupData.storage) {
      const resolved = resolveSelfServeStorage(signupData.storage, billingPeriod);
      totalStorageGb += resolved.addedGb;
      storagePrice = resolved.price;
      storageAddonGb = resolved.addedGb;
    }
    // Add-ons are cycle-bound (migration 20261014000000): expire one cycle out so the extra GB
    // has to be renewed. When no add-on was bought, leave it NULL — the plan's included GB never
    // expires.
    const { computeStorageExpiresAt } = await import("./permissions");
    const storageExpiresAt = storageAddonGb > 0 ? computeStorageExpiresAt(billingPeriod) : null;

    // 8. Populate public.studios
    // upsert, not insert: migration 20260808000000 added a trigger that creates a
    // bare studios row for every organization, so the row already exists by now.
    // This call is what fills in the fields the trigger cannot know.
    await supabaseAdmin.from("studios").upsert({
      id: org.id,
      name: signupData.studioName.trim(),
      owner_email: signupData.email.trim().toLowerCase(),
      plan: signupData.plan.toUpperCase(),
      status: "active",
      storage_gb: totalStorageGb,
      storage_expires_at: storageExpiresAt,
    });

    // 9. Resolve pricing to create subscriptions entry.
    // Re-price with the SAME coupon the order was created with, so the recorded subscription
    // amount matches what the customer was actually charged. resolvePromotion re-checks the
    // coupon's window/eligibility server-side, so a code that expired between order and
    // completion simply stops discounting — the client cannot conjure a discount here.
    const planId = signupData.plan.toLowerCase();
    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const couponCtx = signupData.couponCode ? { couponCode: signupData.couponCode } : {};
    const pricing = resolvePromotion(planId, billingPeriod, couponCtx, offerActive, promotions);
    const couponApplied = !!signupData.couponCode && pricing.promotionApplied?.type === "coupon";

    // Referral: if the code was NOT a coupon, re-derive the same referee discount the order
    // was created with (so the recorded amount matches the charge), attribute the signup, and
    // convert it if this was a qualifying annual purchase. All server-authoritative.
    let planPrice = pricing.finalPrice;

    // Influencer coupon — the authoritative redemption. `redeem_influencer_coupon()` re-runs
    // every rule (active, window, yearly-only, cap) and claims a capacity slot in a single
    // conditional UPDATE, so the discount and the free months come from what the DATABASE
    // authorised, never from the quote the browser was shown. It is idempotent per buyer, so
    // a retried completion cannot consume a second slot or grant a second set of months.
    const {
      resolveInfluencerCoupon,
      redeemInfluencerCoupon,
      extendRenewalByMonths,
      logCouponMonthsGrant,
    } = await import("./influencer-coupon.functions");
    const influencerCoupon =
      signupData.couponCode && !couponApplied
        ? await resolveInfluencerCoupon(supabaseAdmin, signupData.couponCode)
        : null;
    let couponMonthsGranted = 0;
    if (influencerCoupon) {
      const { applyCouponDiscount } = await import("./influencer-coupon");
      const redemption = await redeemInfluencerCoupon(supabaseAdmin, {
        code: influencerCoupon.code,
        userId: context.userId,
        orgId: org.id,
        plan: planId,
        billing: billingPeriod,
        // Pre-discount plan price: the DB derives both what was saved and what was charged
        // from this one number. Storage is added after, at full price.
        planAmount: pricing.finalPrice,
      });
      if (redemption.redeemed) {
        couponMonthsGranted = redemption.months;
        if (redemption.discountPercent > 0) {
          planPrice = applyCouponDiscount(pricing.finalPrice, redemption.discountPercent).price;
        }
      }
    }

    // Referral code — only if the code was neither kind of coupon. There is NO referee
    // discount now: the referee pays full price and gets FREE MONTHS on an annual plan
    // (added to renews_at below), while the referrer's own months are paid by the worker
    // after the hold. attributeReferral/convertReferral still run so the referrer gets credit.
    let refereeReferralMonths = 0;
    if (signupData.couponCode && !couponApplied && !influencerCoupon) {
      const { resolveReferralCode, attributeReferral, convertReferral } =
        await import("./referral.functions");
      const { isSelfReferral, refereeMonths } = await import("./referral");
      const ref = await resolveReferralCode(supabaseAdmin, signupData.couponCode);
      if (ref && !isSelfReferral(ref.referrerId, context.userId)) {
        refereeReferralMonths = refereeMonths(billingPeriod); // 2 on annual, 0 on monthly
        await attributeReferral(supabaseAdmin, {
          codeId: ref.codeId,
          referrerId: ref.referrerId,
          referrerOrgId: ref.referrerOrgId,
          refereeId: context.userId,
          refereeOrgId: org.id,
        });
        await convertReferral(supabaseAdmin, {
          refereeId: context.userId,
          refereePlan: planId,
          refereeBilling: billingPeriod,
          refereePaidAmount: planPrice,
        });
      }
    }
    const amount = planPrice + storagePrice;

    // The term the customer paid for, and then the term they actually get. Free months from a
    // months_free influencer coupon AND from a referral (the referee's reward) are applied
    // HERE, to renews_at, so the free time exists from the moment the subscription does — no
    // worker, no waiting. It moves the renewal date only: storage_gb is set from the storage
    // they bought, at full price, and is untouched by any reward.
    const freeMonthsAtSignup = couponMonthsGranted + refereeReferralMonths;
    const baseRenewsAt = new Date(
      Date.now() + (billingPeriod === "yearly" ? 365 : 30) * 86400000,
    ).toISOString();
    const renewsAt = extendRenewalByMonths(baseRenewsAt, freeMonthsAtSignup);

    // Create Subscription record (defensive against pre-migration schema)
    const fullSub = {
      studio_id: org.id,
      plan: signupData.plan.toUpperCase(),
      status: "Active",
      renews_at: renewsAt,
      amount: amount,
      original_price: amount,
      final_price: amount,
      subscription_date: new Date().toISOString(),
    };
    const basicSub = {
      studio_id: org.id,
      plan: signupData.plan.toUpperCase(),
      status: "Active",
      renews_at: fullSub.renews_at,
      amount: amount,
    };
    let subInsert = await supabaseAdmin.from("subscriptions").insert(fullSub);
    if (
      subInsert.error &&
      /column .* does not exist|Could not find the/i.test(subInsert.error.message)
    ) {
      console.warn(
        "[signup subscriptions] promotion columns missing; falling back:",
        subInsert.error.message,
      );
      subInsert = await supabaseAdmin.from("subscriptions").insert(basicSub);
    }
    if (subInsert.error) {
      console.error("[signup subscriptions] insert failed:", subInsert.error);
    }

    // Count the founder slot, now that the subscription exists. Without this
    // current_claims never moved, so founder_limit could never close the campaign
    // and the "limited founding member" offer was unbounded. Deliberately after the
    // insert and non-fatal: a counter that failed to move must not fail a paid signup.
    if (!subInsert.error && pricing.founderStatus && pricing.promotionApplied?.slug) {
      const { bumpFounderClaim } = await import("./promotion.server");
      await bumpFounderClaim(pricing.promotionApplied.slug);
    }

    // Audit the free months in referral_rewards_log, so every extension of a subscription —
    // referral reward, clawback, or coupon — lands in one trail. The redemption row is the
    // coupon's own ledger; this is the subscription-side record. Written only once the
    // subscription actually exists, and never fatal.
    // A signup uses ONE code field, so it is either a coupon OR a referral — the two months
    // values are mutually exclusive, and renewsAt reflects whichever is non-zero.
    if (!subInsert.error && couponMonthsGranted > 0) {
      await logCouponMonthsGrant(supabaseAdmin, {
        userId: context.userId,
        orgId: org.id,
        plan: signupData.plan.toUpperCase(),
        months: couponMonthsGranted,
        oldRenewsAt: baseRenewsAt,
        newRenewsAt: renewsAt,
      });
    }
    if (!subInsert.error && refereeReferralMonths > 0) {
      await logCouponMonthsGrant(supabaseAdmin, {
        userId: context.userId,
        orgId: org.id,
        plan: signupData.plan.toUpperCase(),
        months: refereeReferralMonths,
        oldRenewsAt: baseRenewsAt,
        newRenewsAt: renewsAt,
        recipientRole: "referee",
      });
    }

    // 10. Log signup audit events
    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "signup_completed",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { email: signupData.email, plan: signupData.plan },
    });

    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "onboard_studio_selected",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { studio_name: signupData.studioName },
    });

    return { ok: true };
  });

const CreateGoogleStudioOnboardingOrderInput = z.object({
  plan: z.enum(["CREATOR", "STUDIO"]),
  billing: z.enum(["monthly", "yearly"]),
  studioName: z.string().min(1),
  storage: z.string().optional(),
});

export const createGoogleStudioOnboardingOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CreateGoogleStudioOnboardingOrderInput.parse(d))
  .handler(async ({ data, context }) => {
    // 1. Resolve pricing using the resolved price function
    const planId = data.plan.toLowerCase(); // creator or studio
    const billingPeriod = data.billing; // monthly or yearly

    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(planId, billingPeriod, {}, offerActive, promotions);
    let amount = pricing.finalPrice;

    // Resolve extra storage price
    if (data.storage) {
      const { STORAGE_TIERS, storageChargePrice } = await import("./pricing.config");
      const storageOpt = STORAGE_TIERS.find((s) => s.id === data.storage);
      if (storageOpt && storageOpt.priceMonthly > 0) {
        amount += storageChargePrice(storageOpt.priceMonthly, billingPeriod);
      }
    }

    // 2. Assert payment environment and get keys
    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    // 3. Call Razorpay API to create Order
    const authString = Buffer.from(keyId + ":" + keySecret).toString("base64");

    let razorpayOrderId = "";
    try {
      const response = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          Authorization: `Basic ${authString}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100), // in paise
          currency: "INR",
          receipt: `google-onboard-${context.userId.slice(0, 8)}`,
        }),
      });

      if (response.ok) {
        const orderData = await response.json();
        razorpayOrderId = orderData.id;
      } else {
        const errText = await response.text();
        console.warn("[razorpay] Failed to create Razorpay Google Onboard server order:", errText);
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

const CreateGoogleInvitationOnboardingOrderInput = z.object({
  plan: z.enum(["STARTER", "PREMIUM"]),
});

export const createGoogleInvitationOnboardingOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CreateGoogleInvitationOnboardingOrderInput.parse(d))
  .handler(async ({ data, context }) => {
    // 1. Resolve pricing
    const planId = data.plan === "STARTER" ? "starter" : "premium";
    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(planId, "one-time", {}, offerActive, promotions);
    const amount = pricing.finalPrice;

    // 2. Assert payment environment and get keys
    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keyId, keySecret } = assertPaymentEnv();

    // 3. Call Razorpay API to create Order
    const authString = Buffer.from(keyId + ":" + keySecret).toString("base64");

    let razorpayOrderId = "";
    try {
      const response = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          Authorization: `Basic ${authString}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Math.round(amount * 100), // in paise
          currency: "INR",
          receipt: `google-invite-onboard-${context.userId.slice(0, 8)}`,
        }),
      });

      if (response.ok) {
        const orderData = await response.json();
        razorpayOrderId = orderData.id;
      } else {
        const errText = await response.text();
        console.warn(
          "[razorpay] Failed to create Razorpay Google Invite Onboard server order:",
          errText,
        );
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

const CompleteGoogleStudioOnboardingInput = z.object({
  orderId: z.string(),
  razorpayPaymentId: z.string(),
  razorpaySignature: z.string(),
  onboardingData: z.object({
    plan: z.enum(["CREATOR", "STUDIO"]),
    billing: z.enum(["monthly", "yearly"]),
    studioName: z.string().min(1),
    storage: z.string().optional(),
  }),
});

export const completeGoogleStudioOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => CompleteGoogleStudioOnboardingInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    const { clientIpFromRequest } = await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);
    const { userId } = context;
    const { onboardingData } = data;

    // 1. Verify Razorpay signature
    const { assertPaymentEnv } = await import("./payments-guard.server");
    const { keySecret } = assertPaymentEnv();

    if (!data.razorpaySignature) {
      throw new Error("Missing payment signature for verification");
    }
    const crypto = await import("crypto");
    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(data.orderId + "|" + data.razorpayPaymentId)
      .digest("hex");
    // Constant-time comparison — a plain !== leaks, via timing, how many bytes matched.
    {
      const _exp = Buffer.from(expectedSignature, "utf8");
      const _got = Buffer.from(String(data.razorpaySignature ?? ""), "utf8");
      if (_exp.length !== _got.length || !crypto.timingSafeEqual(_exp, _got)) {
        throw new Error("Payment signature verification failed");
      }
    }

    // 2. Fetch User Profile
    const { data: profile, error: profFetchErr } = await supabaseAdmin
      .from("profiles")
      .select("email, full_name")
      .eq("id", userId)
      .single();

    if (profFetchErr || !profile) {
      throw new Error("User profile not found");
    }

    // 3. Update Profile to STUDIO user_type
    const { error: profErr } = await supabaseAdmin
      .from("profiles")
      .update({
        user_type: "STUDIO",
        studio: onboardingData.studioName.trim(),
        company_type: "photography",
      })
      .eq("id", userId);

    if (profErr) {
      throw new Error(profErr.message);
    }

    // 4. Create Studio/Organization
    const slug =
      onboardingData.studioName.toLowerCase().replace(/[^a-z0-9]+/g, "-") +
      "-" +
      userId.slice(0, 8);

    const { data: org, error: orgErr } = await supabaseAdmin
      .from("organizations")
      .insert({
        name: onboardingData.studioName.trim(),
        slug,
        company_type: "photography",
        created_by: userId,
        plan: onboardingData.plan.toUpperCase(),
        settings: {
          is_paid: true,
        },
      })
      .select("id")
      .single();

    if (orgErr || !org) {
      throw new Error(orgErr?.message ?? "Failed to create studio workspace");
    }

    // Update profile with org link
    await supabaseAdmin
      .from("profiles")
      .update({ current_organization_id: org.id })
      .eq("id", userId);

    // 5. Create Organization Member (Owner)
    await supabaseAdmin.from("organization_members").insert({
      organization_id: org.id,
      user_id: userId,
      role: "owner",
      accepted_at: new Date().toISOString(),
    });

    // 6. Assign Owner Role in user_roles
    await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: "admin" as any,
    });

    // 7. Resolve storage size — per-plan included (DB-driven), add-ons on top.
    const { INCLUDED_STORAGE_GB, resolveSelfServeStorage } = await import("./pricing.config");
    const { data: planRow } = await supabaseAdmin
      .from("plans")
      .select("storage_included_gb")
      .eq("code", onboardingData.plan.toUpperCase())
      .maybeSingle();
    const includedFromDb = Number(planRow?.storage_included_gb);
    let totalStorageGb =
      includedFromDb > 0
        ? includedFromDb
        : (INCLUDED_STORAGE_GB[onboardingData.plan.toLowerCase()] ?? 100);
    let storagePrice = 0;
    let storageAddonGb = 0;
    if (onboardingData.storage) {
      const resolved = resolveSelfServeStorage(onboardingData.storage, onboardingData.billing);
      totalStorageGb += resolved.addedGb;
      storagePrice = resolved.price;
      storageAddonGb = resolved.addedGb;
    }
    // Add-ons are cycle-bound (migration 20261014000000): expire one cycle out so the extra GB
    // has to be renewed. When no add-on was bought, leave it NULL — the plan's included GB never
    // expires.
    const { computeStorageExpiresAt } = await import("./permissions");
    const storageExpiresAt =
      storageAddonGb > 0 ? computeStorageExpiresAt(onboardingData.billing) : null;

    // 8. Populate public.studios
    // upsert, not insert: migration 20260808000000 added a trigger that creates a
    // bare studios row for every organization, so the row already exists by now.
    // This call is what fills in the fields the trigger cannot know.
    await supabaseAdmin.from("studios").upsert({
      id: org.id,
      name: onboardingData.studioName.trim(),
      owner_email: profile.email.trim().toLowerCase(),
      plan: onboardingData.plan.toUpperCase(),
      status: "active",
      storage_gb: totalStorageGb,
      storage_expires_at: storageExpiresAt,
    });

    // 9. Resolve pricing to create subscriptions entry
    const planId = onboardingData.plan.toLowerCase();
    const billingPeriod = onboardingData.billing;
    const { resolvePromotion } = await import("./promotion");
    const { fetchPricingContext } = await import("./promotion.server");
    const { promotions, offerActive } = await fetchPricingContext();
    const pricing = resolvePromotion(planId, billingPeriod, {}, offerActive, promotions);
    const amount = pricing.finalPrice + storagePrice;

    // Create Subscription record
    const fullSub = {
      studio_id: org.id,
      plan: onboardingData.plan.toUpperCase(),
      status: "Active",
      renews_at: new Date(
        Date.now() + (billingPeriod === "yearly" ? 365 : 30) * 86400000,
      ).toISOString(),
      amount: amount,
      original_price: amount,
      final_price: amount,
      subscription_date: new Date().toISOString(),
    };
    const basicSub = {
      studio_id: org.id,
      plan: onboardingData.plan.toUpperCase(),
      status: "Active",
      renews_at: fullSub.renews_at,
      amount: amount,
    };
    let subInsert = await supabaseAdmin.from("subscriptions").insert(fullSub);
    if (
      subInsert.error &&
      /column .* does not exist|Could not find the/i.test(subInsert.error.message)
    ) {
      subInsert = await supabaseAdmin.from("subscriptions").insert(basicSub);
    }

    // Count the founder slot — see the matching note in completeStudioSignup.
    if (!subInsert.error && pricing.founderStatus && pricing.promotionApplied?.slug) {
      const { bumpFounderClaim } = await import("./promotion.server");
      await bumpFounderClaim(pricing.promotionApplied.slug);
    }

    // 10. Log audit events
    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "signup_completed",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { email: profile.email, plan: onboardingData.plan },
    });

    await supabaseAdmin.from("audit_events").insert({
      user_id: userId,
      event_type: "onboard_studio_selected",
      ip_address: ip,
      user_agent: req.headers.get("user-agent"),
      details: { studio_name: onboardingData.studioName },
    });

    return { ok: true };
  });
