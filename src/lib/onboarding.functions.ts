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

/**
 * Business types onboarding will accept.
 *
 * The other seven exist in COMPANY_TYPES but have no working workspace yet, so
 * the wizard shows them as "coming soon" and cannot select them. Enforced here
 * too — the wizard being unable to send one is not the same as the server
 * refusing it.
 */
const SELECTABLE_COMPANY_TYPES = ["photography", "planner", "videography"] as const;

// role, team_size, weddings_per_month, disabled_modules and recommended_plan are
// no longer collected by the wizard: the first user is always the owner, seats
// come with the plan, modules are a Settings concern, and the plan is decided at
// checkout. They stay optional rather than removed so an older client mid-deploy
// still validates.
const completeInput = z.object({
  organization: z.string().min(2).max(120).optional(),
  studio: z.string().min(2).max(120).optional(),
  full_name: z.string().min(1).max(120).optional().nullable(),
  company_type: z.enum(SELECTABLE_COMPANY_TYPES),
  role: z.enum(ROLES).optional(),
  categories: z.array(z.string().min(1).max(60)).max(20),
  team_size: z.number().int().min(1).max(500).optional(),
  events_per_month: z.number().int().min(0).max(500).optional(),
  weddings_per_month: z.number().int().min(0).max(500).optional(),
  disabled_modules: z.array(z.string().min(1).max(60)).max(50).optional(),
  recommended_plan: z.enum(PLANS).optional(),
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
    // The plan the workspace is already on. Onboarding's last step reports this
    // rather than offering a chooser — the plan is settled at checkout, and a
    // second pick here would just contradict it.
    const { getSubscriptionState } = await import("./subscription.server");
    const sub = await getSubscriptionState(userId);

    return {
      completed: !!profile?.onboarded_at,
      profile: profile ?? null,
      currentRole: roles?.[0]?.role ?? null,
      plan: sub.plan,
      trialEndsAt: sub.trialEndsAt,
    };
  });

export const completeOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => completeInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1. Update profile.
    // Only the fields onboarding still collects are written. The retired ones
    // are omitted rather than written as undefined, so an existing value is left
    // alone instead of being nulled by a wizard that no longer asks for it.
    const orgName = data.organization ?? data.studio ?? "My Organization";
    const base: {
      studio: string;
      categories: string[];
      onboarded_at: string;
      full_name?: string;
      team_size?: number;
      disabled_modules?: string[];
      recommended_plan?: string;
      weddings_per_month?: number;
    } = {
      studio: orgName,
      categories: data.categories,
      onboarded_at: new Date().toISOString(),
    };
    if (data.full_name) base.full_name = data.full_name;
    if (data.team_size !== undefined) base.team_size = data.team_size;
    if (data.disabled_modules !== undefined) base.disabled_modules = data.disabled_modules;
    if (data.recommended_plan !== undefined) base.recommended_plan = data.recommended_plan;
    const eventsPerMonth = data.events_per_month ?? data.weddings_per_month;
    if (eventsPerMonth !== undefined) base.weddings_per_month = eventsPerMonth;

    const { error: pErr } = await supabase
      .from("profiles")
      .update({ ...base, company_type: data.company_type })
      .eq("id", userId);

    if (pErr) {
      console.warn("Profiles company_type constraint fallback engaged:", pErr.message);
      const { error: fbErr } = await supabase.from("profiles").update(base).eq("id", userId);
      if (fbErr) throw fbErr;
    }

    // 2. Assign role — non-privileged, block superadmin explicitly.
    // Defaults to admin: whoever completes onboarding is the first user of the
    // workspace and therefore its owner. Staff arrive later, by invitation.
    const safeRole = ROLES.includes(data.role as (typeof ROLES)[number]) ? data.role! : "admin";

    // Written with the service-role client. public.user_roles has SELECT
    // policies and no INSERT policy, so this write through the user's own
    // client was silently refused by RLS and the result was never checked —
    // onboarding finished "successfully" leaving the owner with no role at all.
    // Still safe: safeRole is narrowed to ROLES, which does not contain
    // superadmin, so escalation is a type error rather than a runtime check.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error: delErr } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", userId)
      .neq("role", "superadmin");
    if (delErr) throw new Error(`Failed to reset roles: ${delErr.message}`);

    const { error: roleErr } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: userId, role: safeRole });
    if (roleErr) throw new Error(`Failed to assign the owner role: ${roleErr.message}`);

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

    // 4. Welcome the new customer + sync them to the marketing audience. The welcome is
    // transactional (they just signed up and expect it) so it goes via ZeptoMail — immediate and
    // free, no Zoho Campaigns paid plan needed (Campaigns automation/triggers require Standard+).
    // The Campaigns sync still runs so the contact is in the Customers list for future broadcasts.
    // Both best-effort and independent — neither may ever fail onboarding.
    try {
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
      const email = authUser?.user?.email as string | undefined;
      if (email) {
        const name = data.full_name || orgName;
        try {
          const { sendWelcomeEmail } = await import("./email.server");
          await sendWelcomeEmail(email, name);
        } catch (mailErr) {
          console.error("[onboarding] welcome email failed:", mailErr);
        }
        try {
          const { addContactToList } = await import("./zoho-campaigns.server");
          await addContactToList(email, name);
        } catch (syncErr) {
          console.error("[onboarding] Zoho Campaigns sync failed:", syncErr);
        }
      }
    } catch (lookupErr) {
      console.error("[onboarding] welcome/sync user lookup failed:", lookupErr);
    }

    return { ok: true, pipelineId };
  });
