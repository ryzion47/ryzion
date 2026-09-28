import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Channels = z.object({
  whatsapp: z.boolean(),
  email: z.boolean(),
  sms: z.boolean(),
  print: z.boolean(),
});

export const listInvites = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("wedding_invites")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) throw new Response(error.message, { status: 400 });
    return data ?? [];
  });

export const createInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        couple_a: z.string().min(1).max(80),
        couple_b: z.string().min(1).max(80),
        wedding_date: z.string().nullable().optional(),
        venue: z.string().max(200).optional().default(""),
        template: z.string().default("marigold"),
        rsvp_slug: z.string().max(80).optional().default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const slug = (data.rsvp_slug || `${data.couple_a}-${data.couple_b}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60);
    const { data: row, error } = await context.supabase
      .from("wedding_invites")
      .insert({
        owner_id: context.userId,
        couple_a: data.couple_a,
        couple_b: data.couple_b,
        wedding_date: data.wedding_date ?? null,
        venue: data.venue ?? "",
        template: data.template,
        rsvp_slug: slug,
      })
      .select("*")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return row;
  });

export const updateInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        id: z.string().uuid(),
        couple_a: z.string().max(80).optional(),
        couple_b: z.string().max(80).optional(),
        wedding_date: z.string().nullable().optional(),
        venue: z.string().max(200).optional(),
        template: z.string().optional(),
        rsvp_slug: z.string().max(80).optional(),
        recipient_count: z.number().int().min(0).optional(),
        channels: Channels.optional(),
        status: z.enum(["draft", "scheduled", "sent"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { id, ...patch } = data;
    const { data: row, error } = await context.supabase
      .from("wedding_invites")
      .update({ ...patch, version: undefined })
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return row;
  });

export const deleteInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "delete this invitation");
    const { error } = await context.supabase.from("wedding_invites").delete().eq("id", data.id);
    if (error) throw new Response(error.message, { status: 400 });
    return { ok: true };
  });
