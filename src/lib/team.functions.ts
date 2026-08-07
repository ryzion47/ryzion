import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
    const { assertWithinLimit } = await import("./subscription.server");
    await assertWithinLimit(context.userId, "team_members");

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
    return row;
  });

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
