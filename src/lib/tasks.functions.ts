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
  .validator((d: unknown) => taskInput.parse(d))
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
  .validator((d: unknown) => taskInput.partial().extend({ id: z.string().uuid() }).parse(d))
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
  .validator((d: unknown) =>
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
  .validator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "delete this task");
    const { error } = await context.supabase
      .from("crm_tasks")
      .delete()
      .eq("id", data.id)
      .eq("owner_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Client-facing view
// ---------------------------------------------------------------------------

/**
 * What a client is allowed to see of a task. Deliberately narrower than `Task`: `notes`,
 * `assignee` and `priority` are internal — notes carry things like "chase them for the
 * balance", assignee names staff, and priority is triage the client should not be reading.
 */
export type ClientTask = {
  id: string;
  title: string;
  status: ClientTaskStatus;
  due_date: string | null;
  completed_at: string | null;
};

export type ClientTaskStatus = "new" | "in_progress" | "delivered";

export const CLIENT_TASK_COLUMNS: { id: ClientTaskStatus; name: string }[] = [
  { id: "new", name: "New" },
  { id: "in_progress", name: "In Progress" },
  { id: "delivered", name: "Delivered" },
];

/**
 * The studio board has four columns; the client sees three. `review` is the studio checking
 * its own work — from outside that is indistinguishable from "still being worked on", and
 * surfacing it would tell a client their delivery is under internal review, which is not
 * theirs to know.
 */
export function toClientTaskStatus(status: TaskStatus): ClientTaskStatus {
  switch (status) {
    case "backlog":
      return "new";
    case "in_progress":
    case "review":
      return "in_progress";
    case "done":
      return "delivered";
  }
}

/**
 * Tasks for the signed-in client's own event.
 *
 * `crm_tasks` is owner_id-scoped with an RLS policy of `auth.uid() = owner_id`, so a client
 * reading it through the user-scoped client gets nothing — the studio owns the rows, not the
 * client. This runs as service_role to get past that, which means the lead lookup below is
 * the ONLY thing standing between one client and every other client's tasks. It resolves the
 * lead from `client_user_id = caller` and never from anything the caller sends.
 */
export const getClientTasks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // The caller's own lead, read under RLS as the caller. A client with no lead gets an
    // empty board rather than falling through to an unscoped query.
    const { data: lead, error: leadErr } = await context.supabase
      .from("crm_leads")
      .select("id")
      .eq("client_user_id", userId)
      .maybeSingle();
    if (leadErr) throw new Error(leadErr.message);
    if (!lead?.id) return [] as ClientTask[];

    const { data, error } = await supabaseAdmin
      .from("crm_tasks")
      .select("id,title,status,due_date,completed_at,position")
      .eq("lead_id", lead.id)
      .order("position");
    if (error) throw new Error(error.message);

    type TaskRow = Pick<Task, "id" | "title" | "status" | "due_date" | "completed_at">;
    return ((data ?? []) as TaskRow[]).map((t): ClientTask => ({
      id: t.id,
      title: t.title,
      status: toClientTaskStatus(t.status),
      due_date: t.due_date,
      completed_at: t.completed_at,
    }));
  });
