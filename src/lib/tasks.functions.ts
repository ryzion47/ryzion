import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export type TaskStatus = "backlog" | "in_progress" | "review" | "done";
export type TaskPriority = "low" | "med" | "high";

export type Task = {
  id: string;
  lead_id: string | null;
  title: string;
  notes: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string | null;
  assignee: string | null;
  position: number;
  completed_at: string | null;
  updated_at: string;
};

const taskInput = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(4000).optional().nullable(),
  priority: z.enum(["low", "med", "high"]).optional(),
  status: z.enum(["backlog", "in_progress", "review", "done"]).optional(),
  due_date: z.string().optional().nullable(),
  assignee: z.string().max(60).optional().nullable(),
  lead_id: z.string().uuid().optional().nullable(),
});

export const listTasks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("crm_tasks")
      .select(
        "id,lead_id,title,notes,priority,status,due_date,assignee,position,completed_at,updated_at",
      )
      .eq("owner_id", context.userId)
      .order("status")
      .order("position");
    if (error) throw new Error(error.message);
    return (data ?? []) as Task[];
  });

export const createTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => taskInput.parse(d))
  .handler(async ({ data, context }) => {
    const status = data.status ?? "backlog";
    const { data: last } = await context.supabase
      .from("crm_tasks")
      .select("position")
      .eq("owner_id", context.userId)
      .eq("status", status)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextPos = (last?.position ?? -1) + 1;
    const { data: inserted, error } = await context.supabase
      .from("crm_tasks")
      .insert({
        owner_id: context.userId,
        title: data.title,
        notes: data.notes ?? null,
        priority: data.priority ?? "med",
        status,
        due_date: data.due_date ?? null,
        assignee: data.assignee ?? null,
        lead_id: data.lead_id ?? null,
        position: nextPos,
      })
      .select(
        "id,lead_id,title,notes,priority,status,due_date,assignee,position,completed_at,updated_at",
      )
      .single();
    if (error) throw new Error(error.message);
    return inserted as Task;
  });

export const updateTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => taskInput.partial().extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    const clean: Partial<Task> = { ...patch } as Partial<Task>;
    if (patch.status === "done") clean.completed_at = new Date().toISOString();
    if (patch.status && patch.status !== "done") clean.completed_at = null;
    const { error } = await context.supabase
      .from("crm_tasks")
      .update(clean)
      .eq("id", id)
      .eq("owner_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const moveTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["backlog", "in_progress", "review", "done"]),
        position: z.number().int().min(0),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const patch: Partial<Task> = { status: data.status, position: data.position };
    if (data.status === "done") patch.completed_at = new Date().toISOString();
    else patch.completed_at = null;
    const { error } = await context.supabase
      .from("crm_tasks")
      .update(patch)
      .eq("id", data.id)
      .eq("owner_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("crm_tasks")
      .delete()
      .eq("id", data.id)
      .eq("owner_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
