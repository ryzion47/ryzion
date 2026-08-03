import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const PreferencesSchema = z.object({
  two_factor: z.boolean(),
  portal_branding: z.boolean(),
  auto_invoicing: z.boolean(),
  marketplace_listing: z.boolean(),
  copilot_enabled: z.boolean(),
});

export const getStudioSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select(
        "id,email,full_name,studio,company_type,legal_name,gstin,phone,address,website,preferences,avatar_url,recommended_plan",
      )
      .eq("id", context.userId)
      .maybeSingle();
    if (error) throw new Response(error.message, { status: 400 });
    return data;
  });

export const updateStudioSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        studio: z.string().max(120).optional(),
        full_name: z.string().max(120).optional(),
        legal_name: z.string().max(200).nullable().optional(),
        gstin: z.string().max(20).nullable().optional(),
        phone: z.string().max(30).nullable().optional(),
        address: z.string().max(400).nullable().optional(),
        website: z.string().max(200).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("profiles")
      .update(data)
      .eq("id", context.userId)
      .select("*")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return row;
  });

export const updatePreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ preferences: PreferencesSchema }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("profiles")
      .update({ preferences: data.preferences })
      .eq("id", context.userId)
      .select("preferences")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return row;
  });

export const getSubscriptionDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: profile, error: pErr } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    if (pErr || !profile?.current_organization_id) {
      return { plan: "FREE" };
    }
    const { data: org, error: oErr } = await supabase
      .from("organizations")
      .select("plan")
      .eq("id", profile.current_organization_id)
      .single();
    if (oErr || !org) {
      return { plan: "FREE" };
    }
    return { plan: org.plan || "FREE" };
  });

export const updateSubscriptionPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ plan: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: profile, error: pErr } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();
    if (pErr || !profile?.current_organization_id) {
      throw new Error("No organization found");
    }
    const { error: uErr } = await supabase
      .from("organizations")
      .update({ plan: data.plan })
      .eq("id", profile.current_organization_id);
    if (uErr) {
      throw new Error(`Failed to update plan: ${uErr.message}`);
    }
    return { ok: true, plan: data.plan };
  });
