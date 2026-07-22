import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  event_type: "shoot" | "meeting" | "wedding" | "delivery" | "call" | "other";
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  color: string;
  project_id: string | null;
  created_at: string;
  updated_at: string;
};

export const listEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { from?: string; to?: string }) => i ?? {})
  .handler(async ({ context, data }) => {
    let q = context.supabase
      .from("calendar_events")
      .select("*")
      .order("starts_at", { ascending: true });
    if (data?.from) q = q.gte("starts_at", data.from);
    if (data?.to) q = q.lte("starts_at", data.to);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? []) as CalendarEvent[];
  });

export const createEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: {
      title: string;
      description?: string | null;
      event_type?: CalendarEvent["event_type"];
      starts_at: string;
      ends_at?: string | null;
      all_day?: boolean;
      location?: string | null;
      color?: string;
      project_id?: string | null;
    }) => i,
  )
  .handler(async ({ context, data }) => {
    if (!data.title?.trim()) throw new Error("Title required");
    if (!data.starts_at) throw new Error("Start time required");

    // Enforce subscription plan active event limits
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id, plan")
      .eq("id", context.userId)
      .single();

    let userPlan = profile?.plan || "FREE";
    if (profile?.current_organization_id) {
      const { data: org } = await supabaseAdmin
        .from("organizations")
        .select("plan")
        .eq("id", profile.current_organization_id)
        .single();
      if (org) userPlan = org.plan;
    }

    const upperPlan = userPlan.toUpperCase();
    let planCode = "FREE";
    if (upperPlan === "STARTER" || upperPlan === "CREATOR") {
      planCode = "CREATOR";
    } else if (upperPlan === "PROFESSIONAL" || upperPlan === "STUDIO") {
      planCode = "STUDIO";
    } else if (upperPlan === "BUSINESS" || upperPlan === "GROWTH") {
      planCode = "GROWTH";
    } else {
      planCode = upperPlan;
    }

    const eventLimits: Record<string, number> = {
      FREE: 5,
      CREATOR: 25,
      STUDIO: Infinity,
      GROWTH: Infinity,
      ENTERPRISE: Infinity,
    };

    const limit = eventLimits[planCode] ?? 5;

    if (limit !== Infinity) {
      const { count, error: countErr } = await supabaseAdmin
        .from("calendar_events")
        .select("*", { count: "exact", head: true })
        .eq("owner_id", context.userId);

      if (countErr) throw countErr;

      if ((count || 0) >= limit) {
        throw new Error(
          `Event limit reached for plan "${planCode}". ` +
            `Your plan allows up to ${limit} active events. Please upgrade your subscription.`,
        );
      }
    }

    const { data: row, error } = await context.supabase
      .from("calendar_events")
      .insert({
        owner_id: context.userId,
        title: data.title.trim(),
        description: data.description ?? null,
        event_type: data.event_type ?? "meeting",
        starts_at: data.starts_at,
        ends_at: data.ends_at ?? null,
        all_day: data.all_day ?? false,
        location: data.location ?? null,
        color: data.color ?? "#5B7FFF",
        project_id: data.project_id ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as CalendarEvent;
  });

export const updateEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: {
      id: string;
      title?: string;
      description?: string | null;
      event_type?: CalendarEvent["event_type"];
      starts_at?: string;
      ends_at?: string | null;
      all_day?: boolean;
      location?: string | null;
      color?: string;
      project_id?: string | null;
    }) => i,
  )
  .handler(async ({ context, data }) => {
    const { id, ...patch } = data;
    const { data: row, error } = await context.supabase
      .from("calendar_events")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as CalendarEvent;
  });

export const deleteEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => i)
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("calendar_events").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
