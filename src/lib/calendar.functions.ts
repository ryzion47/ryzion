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
  .validator((i: { from?: string; to?: string }) => i ?? {})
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
  .validator(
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
    const { resolveUserPermissions } = await import("./permissions");
    const permissions = await resolveUserPermissions(context.userId);
    const limit = permissions.maxEvents;

    if (limit !== Infinity) {
      const { count, error: countErr } = await context.supabase
        .from("calendar_events")
        .select("id", { count: "exact", head: true });

      if (countErr) throw countErr;

      if ((count || 0) >= limit) {
        throw new Error(
          `Event limit reached. ` +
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
        color: data.color ?? "#4A5BE0",
        project_id: data.project_id ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as CalendarEvent;
  });

export const updateEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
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
  .validator((i: { id: string }) => i)
  .handler(async ({ context, data }) => {
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "delete this event");
    const { error } = await context.supabase.from("calendar_events").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
