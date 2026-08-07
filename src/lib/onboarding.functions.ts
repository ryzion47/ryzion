import { createServerFn } from "@tanstack/react-start";
import {
  requireSupabaseAuth,
  requireSupabaseAuthAllowExpired,
} from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

import { BUSINESS_TYPES, type BusinessTypeCode } from "./business-engine";

const COMPANY_TYPES = [
  "photography",
  "planner",
  "event_company",
  "videography",
  "decor",
  "makeup",
  "rental",
  "venue",
  "corporate",
  "custom",
] as const;

const ROLES = ["admin", "staff", "photographer", "vendor"] as const;
const PLANS = ["creator", "studio", "growth", "enterprise"] as const;

const completeInput = z.object({
  organization: z.string().min(2).max(120).optional(),
  studio: z.string().min(2).max(120).optional(),
  full_name: z.string().min(1).max(120).optional().nullable(),
  company_type: z.string(),
  role: z.enum(ROLES),
  categories: z.array(z.string().min(1).max(60)).max(20),
  team_size: z.number().int().min(1).max(500),
  events_per_month: z.number().int().min(0).max(500).optional(),
  weddings_per_month: z.number().int().min(0).max(500).optional(),
  disabled_modules: z.array(z.string().min(1).max(60)).max(50),
  recommended_plan: z.enum(PLANS),
});

/** Preset stages per business type. */
function stagesForType(type: string) {
  const meta = BUSINESS_TYPES[type as BusinessTypeCode] ?? BUSINESS_TYPES.custom;
  return meta.defaultPipeline;
}

// Allow-expired: the app shell calls this on every load. If it threw for a
// locked tenant the whole app would error out instead of rendering the paywall
// that tells the user how to unlock it.
export const getOnboardingStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuthAllowExpired])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: profile }, { data: roles }] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "full_name,email,studio,company_type,categories,onboarded_at,team_size,weddings_per_month,disabled_modules,recommended_plan",
        )
        .eq("id", userId)
        .maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", userId),
    ]);
    return {
      completed: !!profile?.onboarded_at,
      profile: profile ?? null,
      currentRole: roles?.[0]?.role ?? null,
    };
  });

export const completeOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => completeInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1. Update profile
    const orgName = data.organization ?? data.studio ?? "My Organization";
    const { error: pErr } = await supabase
      .from("profiles")
      .update({
        full_name: data.full_name ?? undefined,
        studio: orgName,
        company_type: data.company_type,
        categories: data.categories,
        team_size: data.team_size,
        weddings_per_month: data.events_per_month ?? data.weddings_per_month ?? 0,
        disabled_modules: data.disabled_modules,
        recommended_plan: data.recommended_plan,
        onboarded_at: new Date().toISOString(),
      })
      .eq("id", userId);

    if (pErr) {
      console.warn("Profiles company_type constraint fallback engaged:", pErr.message);
      const { error: fbErr } = await supabase
        .from("profiles")
        .update({
          full_name: data.full_name ?? undefined,
          studio: orgName,
          categories: data.categories,
          team_size: data.team_size,
          disabled_modules: data.disabled_modules,
          recommended_plan: data.recommended_plan,
          onboarded_at: new Date().toISOString(),
        })
        .eq("id", userId);
      if (fbErr) throw fbErr;
    }

    // 2. Assign role — non-privileged, block superadmin explicitly
    const safeRole = ROLES.includes(data.role as (typeof ROLES)[number]) ? data.role : "staff";
    await supabase.from("user_roles").delete().eq("user_id", userId).neq("role", "superadmin");
    await supabase.from("user_roles").insert({ user_id: userId, role: safeRole });

    // 3. Default pipeline + stages (idempotent)
    const { data: existing } = await supabase
      .from("crm_pipelines")
      .select("id")
      .eq("owner_id", userId)
      .eq("is_default", true)
      .maybeSingle();

    let pipelineId = existing?.id as string | undefined;
    if (!pipelineId) {
      const { data: pipe, error: piErr } = await supabase
        .from("crm_pipelines")
        .insert({ owner_id: userId, name: `${orgName} Sales`, is_default: true })
        .select("id")
        .single();
      if (piErr) throw piErr;
      pipelineId = pipe.id as string;
      const pid = pipelineId;
      const stages = stagesForType(data.company_type).map((s, i) => ({
        pipeline_id: pid,
        owner_id: userId,
        name: s.name,
        color: s.color,
        position: i,
        is_won: s.is_won ?? false,
        is_lost: s.is_lost ?? false,
      }));
      await supabase.from("crm_stages").insert(stages);
    }

    return { ok: true, pipelineId };
  });
