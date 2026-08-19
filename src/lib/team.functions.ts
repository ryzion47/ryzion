import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { planMeetsMinimum } from "@/lib/pricing.config";

export const listTeamMembers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("team_members")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      full_name: string;
      role?: string;
      email?: string;
      phone?: string;
      city?: string;
      base_salary?: number;
      tint?: string;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    // Enforce the plan's team-seat cap. The generic assertWithinLimit reads the
    // subscription_limits table (only FREE is seeded) and counts organization_members, not the
    // team_members staff rows this page creates — so it never fired for STUDIO/CREATOR/GROWTH.
    // pricing.config is the documented source of truth and the same limit the UI shows, so cap
    // against it, counting the actual staff rows (RLS-scoped, matching listTeamMembers).
    const { getSubscriptionState } = await import("./subscription.server");
    const state = await getSubscriptionState(context.userId);
    if (!state.isSuperadmin) {
      const { BUSINESS_PLANS } = await import("./pricing.config");
      const planCfg = BUSINESS_PLANS.find(
        (p) => p.dbKey === state.plan || p.id.toUpperCase() === state.plan,
      );
      const limit = planCfg?.limits.teamLimit;
      if (typeof limit === "number" && limit > 0 && limit < 99999) {
        const { count } = await context.supabase
          .from("team_members")
          .select("id", { count: "exact", head: true });
        if ((count ?? 0) >= limit) {
          throw new Error(
            `Your ${planCfg?.name ?? state.plan} plan includes ${limit} team seats. ` +
              `Upgrade to add more team members.`,
          );
        }
      }
    }

    const { data: row, error } = await context.supabase
      .from("team_members")
      .insert({
        owner_id: context.userId,
        full_name: data.full_name,
        role: data.role || "Crew",
        email: data.email || null,
        phone: data.phone || null,
        city: data.city || null,
        base_salary: data.base_salary ?? 0,
        tint: data.tint || "from-violet-400 to-indigo-300",
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    // Staff login: when an email is given and the plan includes the Staff Portal (Studio+),
    // provision a real auth account so the member can sign in. The member gets the 'staff'
    // role, so module-access governs what they can see and the owner controls it from
    // Team & roles. Never throws into the invite: a login hiccup must not lose the roster row.
    let login: { email: string; tempPassword?: string; existing: boolean } | null = null;
    const email = data.email?.trim().toLowerCase();
    if (email && planMeetsMinimum(state.plan, "STUDIO")) {
      try {
        login = await provisionStaffLogin(context.userId, row.id, {
          email,
          fullName: data.full_name,
        });
      } catch (err) {
        console.warn("[team] staff login provisioning failed:", (err as any)?.message);
      }
    }

    return { member: row, login };
  });

/**
 * Create (or link) a login for a staff roster row. Runs as service_role because it touches
 * auth + cross-tenant tables. Reuses an existing profile by email rather than failing, mirroring
 * the client-account flow in confirmProposalBooking.
 */
async function provisionStaffLogin(
  ownerId: string,
  teamMemberId: string,
  input: { email: string; fullName: string },
): Promise<{ email: string; tempPassword?: string; existing: boolean }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;

  const { data: ownerProfile } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", ownerId)
    .maybeSingle();
  const orgId: string | null = ownerProfile?.current_organization_id ?? null;
  if (!orgId) throw new Error("Owner has no active organization");

  // Reuse an existing account if this email already has one.
  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .eq("email", input.email)
    .maybeSingle();

  let userId: string | undefined = existing?.id;
  let tempPassword: string | undefined;

  if (!userId) {
    const { randomBytes } = await import("node:crypto");
    tempPassword = "Staff@" + randomBytes(12).toString("base64url").slice(0, 16);
    const { data: authUser, error: authErr } = await admin.auth.admin.createUser({
      email: input.email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: input.fullName },
    });
    if (authErr || !authUser?.user) {
      throw new Error(authErr?.message ?? "Failed to create staff account");
    }
    userId = authUser.user.id;

    await admin.from("profiles").upsert({
      id: userId,
      email: input.email,
      full_name: input.fullName,
      current_organization_id: orgId,
      user_type: "STUDIO",
      // Staff join an already-onboarded workspace — never send them through the owner's
      // first-run onboarding flow.
      onboarded_at: new Date().toISOString(),
    });

    await admin.from("user_roles").insert({ user_id: userId, role: "staff" });
  }

  // Ensure org membership (idempotent on the unique (organization_id, user_id)).
  await admin.from("organization_members").upsert(
    {
      organization_id: orgId,
      user_id: userId,
      role: "employee",
      invited_by: ownerId,
      accepted_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,user_id" },
  );

  // Link the roster row to the account.
  await admin.from("team_members").update({ user_id: userId }).eq("id", teamMemberId);

  return { email: input.email, tempPassword, existing: !tempPassword };
}

export const updateTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      id: string;
      full_name?: string;
      role?: string;
      email?: string | null;
      phone?: string | null;
      city?: string | null;
      status?: "active" | "inactive" | "on_leave";
      load_pct?: number;
      jobs_count?: number;
      rating?: number;
      base_salary?: number;
      notes?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    const { data: row, error } = await context.supabase
      .from("team_members")
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { id: string }) => data)
  .handler(async ({ data, context }) => {
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "remove a team member");
    const { error } = await context.supabase.from("team_members").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listAttendance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: { day?: string }) => data)
  .handler(async ({ data, context }) => {
    const day = data.day ?? new Date().toISOString().slice(0, 10);
    const { data: rows, error } = await context.supabase
      .from("team_attendance")
      .select("*")
      .eq("day", day);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const markAttendance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      member_id: string;
      day?: string;
      status: "present" | "absent" | "leave" | "half_day";
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const day = data.day ?? new Date().toISOString().slice(0, 10);
    const { data: row, error } = await context.supabase
      .from("team_attendance")
      .upsert(
        {
          owner_id: context.userId,
          member_id: data.member_id,
          day,
          status: data.status,
        },
        { onConflict: "member_id,day" },
      )
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });
