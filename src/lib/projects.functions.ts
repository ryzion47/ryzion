import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ProjectRow = {
  id: string;
  name: string;
  type: string;
  event_date: string | null;
  progress: number;
  team_size: number;
  budget_inr: number;
  status: string;
  accent: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export const listProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("projects")
      .select("*")
      .order("event_date", { ascending: true, nullsFirst: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as ProjectRow[];
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: {
      name: string;
      type?: string;
      event_date?: string | null;
      team_size?: number;
      budget_inr?: number;
      status?: string;
      accent?: string;
      notes?: string | null;
    }) => i,
  )
  .handler(async ({ context, data }) => {
    if (!data.name?.trim()) throw new Error("Name required");
    const { data: row, error } = await context.supabase
      .from("projects")
      .insert({
        owner_id: context.userId,
        name: data.name.trim(),
        type: data.type ?? "Wedding",
        event_date: data.event_date ?? null,
        team_size: data.team_size ?? 1,
        budget_inr: data.budget_inr ?? 0,
        status: data.status ?? "Planning",
        accent: data.accent ?? "from-rose-400 to-orange-300",
        notes: data.notes ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as ProjectRow;
  });

export const updateProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: {
      id: string;
      name?: string;
      type?: string;
      event_date?: string | null;
      progress?: number;
      team_size?: number;
      budget_inr?: number;
      status?: string;
      accent?: string;
      notes?: string | null;
    }) => i,
  )
  .handler(async ({ context, data }) => {
    const { id, ...patch } = data;
    const { data: row, error } = await context.supabase
      .from("projects")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as ProjectRow;
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => i)
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("projects").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
