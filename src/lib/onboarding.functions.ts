import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const COMPANY_TYPES = [
  "photography",
  "planner",
  "venue",
  "decor",
  "invitation",
  "catering",
  "makeup",
] as const;

const ROLES = ["admin", "staff", "photographer", "vendor"] as const;
const PLANS = ["creator", "studio", "growth", "enterprise"] as const;

const completeInput = z.object({
  studio: z.string().min(2).max(120),
  full_name: z.string().min(1).max(120).optional().nullable(),
  company_type: z.enum(COMPANY_TYPES),
  role: z.enum(ROLES),
  categories: z.array(z.string().min(1).max(60)).max(20),
  team_size: z.number().int().min(1).max(500),
  weddings_per_month: z.number().int().min(0).max(500),
  disabled_modules: z.array(z.string().min(1).max(60)).max(50),
  recommended_plan: z.enum(PLANS),
});

/** Preset stages per company type. Keeps 6-column shape; renames + colors. */
function stagesForType(type: (typeof COMPANY_TYPES)[number]) {
  const base = [
    { name: "New Enquiry", color: "#5B7FFF" },
    { name: "Qualified", color: "#8B5CF6" },
    { name: "Proposal Sent", color: "#EC4899" },
    { name: "Negotiation", color: "#F59E0B" },
    { name: "Booked", color: "#10B981", is_won: true },
    { name: "Lost", color: "#EF4444", is_lost: true },
  ] as Array<{ name: string; color: string; is_won?: boolean; is_lost?: boolean }>;

  const overrides: Record<string, string[]> = {
    photography: [
      "New Enquiry",
      "Shoot Discussed",
      "Quote Sent",
      "Advance Pending",
      "Booked",
      "Lost",
    ],
    planner: ["Discovery Call", "Site Visit", "Proposal Sent", "Contract Review", "Booked", "Lost"],
    venue: ["Inquiry", "Site Tour Booked", "Hold Applied", "Contract Sent", "Booked", "Lost"],
    decor: ["Brief Received", "Mood Board Sent", "Quote Sent", "Sampling", "Confirmed", "Lost"],
    invitation: [
      "New Enquiry",
      "Design Draft",
      "Proof Approved",
      "Print Queue",
      "Delivered",
      "Lost",
    ],
    catering: ["New Enquiry", "Menu Tasting", "Quote Sent", "Contract Sent", "Confirmed", "Lost"],
    makeup: ["New Enquiry", "Trial Booked", "Quote Sent", "Advance Pending", "Confirmed", "Lost"],
  };
  const names = overrides[type];
  if (!names) return base;
  return base.map((s, i) => ({ ...s, name: names[i] ?? s.name }));
}

export const getOnboardingStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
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
  .inputValidator((d: unknown) => completeInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1. Update profile
    const { error: pErr } = await supabase
      .from("profiles")
      .update({
        full_name: data.full_name ?? undefined,
        studio: data.studio,
        company_type: data.company_type,
        categories: data.categories,
        team_size: data.team_size,
        weddings_per_month: data.weddings_per_month,
        disabled_modules: data.disabled_modules,
        recommended_plan: data.recommended_plan,
        onboarded_at: new Date().toISOString(),
      })
      .eq("id", userId);
    if (pErr) throw pErr;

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
        .insert({ owner_id: userId, name: `${data.studio} Sales`, is_default: true })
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
