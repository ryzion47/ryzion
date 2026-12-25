import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { planMeetsMinimum } from "@/lib/pricing.config";

export const listTeamMembers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data, error }, { data: allocations }] = await Promise.all([
      context.supabase.from("team_members").select("*").order("created_at", { ascending: false }),
      context.supabase.from("project_team_members").select("member_id, projects ( status )"),
    ]);
    if (error) throw new Error(error.message);
    // Active projects each member is allocated to. The card showed a stored jobs_count that
    // nothing updated, so it stayed at "0 weddings" after an allocation (ISSUE-048).
    const done = new Set(["completed", "cancelled", "delivered", "archived"]);
    const active = new Map<string, number>();
    for (const a of (allocations ?? []) as {
      member_id: string;
      projects: { status: string | null } | null;
    }[]) {
      const status = String(a.projects?.status ?? "").toLowerCase();
      if (done.has(status)) continue;
      active.set(a.member_id, (active.get(a.member_id) ?? 0) + 1);
    }
    return (data ?? []).map((m) => ({ ...m, jobs_count: active.get(m.id) ?? 0 }));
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
    // A bad address was stored as-is and the member added with no error (QA 25 Dec, ISSUE-073).
    const { emailProblem, phoneProblem } = await import("./contact-validation");
    if (!data.full_name?.trim()) throw new Error("Add the team member's name.");
    const badEmail = emailProblem(data.email);
    if (badEmail) throw new Error(badEmail);
    const badPhone = phoneProblem(data.phone);
    if (badPhone) throw new Error(badPhone);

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

/* ───────────────────────────────────────────── Staff self-service punch in / punch out */

/** True when the org the roster owner belongs to is on Growth+ (where Attendance/HR lives). */
async function ownerPlanIsGrowth(admin: any, ownerId: string): Promise<boolean> {
  const { data: prof } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", ownerId)
    .maybeSingle();
  const orgId = prof?.current_organization_id;
  if (!orgId) return false;
  const { data: org } = await admin
    .from("organizations")
    .select("plan")
    .eq("id", orgId)
    .maybeSingle();
  return planMeetsMinimum(org?.plan ?? "FREE", "GROWTH");
}

/**
 * The signed-in staff member's own attendance for today, plus whether punching is available on
 * their studio's plan. Runs as service_role because a staff account can't see its own
 * team_members row through owner-scoped RLS.
 */
export const getMyAttendanceToday = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: member } = await admin
      .from("team_members")
      .select("id, owner_id, full_name")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!member) return { linked: false as const };

    const punchEnabled = await ownerPlanIsGrowth(admin, member.owner_id);
    const today = new Date().toISOString().slice(0, 10);
    const { data: rec } = await admin
      .from("team_attendance")
      .select("status, check_in_at, check_out_at")
      .eq("member_id", member.id)
      .eq("day", today)
      .maybeSingle();

    return {
      linked: true as const,
      punchEnabled,
      memberName: member.full_name as string,
      status: (rec?.status ?? null) as string | null,
      checkInAt: (rec?.check_in_at ?? null) as string | null,
      checkOutAt: (rec?.check_out_at ?? null) as string | null,
    };
  });

/** Record the caller's own punch in/out for today. Growth-gated; one in and one out per day. */
export const punchInOut = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ action: z.enum(["in", "out"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: member } = await admin
      .from("team_members")
      .select("id, owner_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!member) throw new Error("No staff profile is linked to your account.");

    if (!(await ownerPlanIsGrowth(admin, member.owner_id))) {
      throw new Error("Attendance punch-in is available on the Growth plan.");
    }

    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    const { data: existing } = await admin
      .from("team_attendance")
      .select("id, check_in_at, check_out_at")
      .eq("member_id", member.id)
      .eq("day", today)
      .maybeSingle();

    if (data.action === "in") {
      if (existing?.check_in_at) throw new Error("You've already punched in today.");
      await admin.from("team_attendance").upsert(
        {
          owner_id: member.owner_id,
          member_id: member.id,
          day: today,
          status: "present",
          check_in_at: now,
        },
        { onConflict: "member_id,day" },
      );
      return { action: "in" as const, at: now };
    }

    if (!existing?.check_in_at) throw new Error("Punch in before punching out.");
    if (existing?.check_out_at) throw new Error("You've already punched out today.");
    await admin.from("team_attendance").update({ check_out_at: now }).eq("id", existing.id);
    return { action: "out" as const, at: now };
  });
