import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type SecurityEventRow = {
  id: string;
  created_at: string;
  event_type: string;
  severity: string;
  ip: string | null;
  user_id: string | null;
  email: string | null;
  bucket: string | null;
  route: string | null;
  detail:
    | string
    | number
    | boolean
    | null
    | Record<string, string | number | boolean | null>
    | Array<string | number | boolean | null>;
};

export const adminListSecurityEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z
      .object({
        limit: z.number().int().min(1).max(500).default(200),
        eventType: z.string().optional(),
      })
      .parse(raw ?? {}),
  )
  .handler(async ({ data, context }): Promise<SecurityEventRow[]> => {
    // RLS restricts SELECT to superadmins already; still enforce belt-and-braces.
    const { data: isAdmin } = await context.supabase.rpc(
      "has_role" as never,
      {
        _user_id: context.userId,
        _role: "superadmin",
      } as never,
    );
    if (!isAdmin) throw new Response("Forbidden", { status: 403 });

    let q = context.supabase
      .from("security_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.eventType) q = q.eq("event_type", data.eventType);
    const { data: rows, error } = await q;
    if (error) throw new Response(error.message, { status: 500 });
    return (rows ?? []) as unknown as SecurityEventRow[];
  });
