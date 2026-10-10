import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface UserPermissions {
  canUseCRM: boolean;
  canUseWebsiteBuilder: boolean;
  canUseInvitations: boolean;
  canUseGallery: boolean;
  /** The AI assistant / Copilot. Growth-plan and above. */
  canUseAI: boolean;
  canUseAIFaceScan: boolean;
  canUseClientPortal: boolean;
  canUseStaffPortal: boolean;
  canUseFinance: boolean;
  canUsePayroll: boolean;
  canUseAttendance: boolean;
  canUseAutomation: boolean;
  canUseAPI: boolean;
  canUseStorage: boolean;

  maxOrganizations: number;
  maxTeamMembers: number;
  maxClients: number;
  maxEvents: number;
  maxStorageMb: number;
  maxInvitations: number;
  maxAutomationRuns: number;
  maxApiRequests: number;
}

/**
 * Returns capabilities and limits for any normalized plan code.
 */
export function getPermissionsForPlan(planName: string): UserPermissions {
  const plan = planName.toUpperCase();

  // Unified Capabilities
  const canUseCRM = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseWebsiteBuilder = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseInvitations =
    plan === "STARTER" ||
    plan === "PREMIUM" ||
    plan === "STUDIO" ||
    plan === "GROWTH" ||
    plan === "ENTERPRISE";
  const canUseGallery = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  // AI (assistant / Copilot) is a Growth-plan capability and is being rolled out — gate it to
  // Growth and above so it stays hidden on Creator/Studio until release.
  const canUseAI = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseAIFaceScan = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseClientPortal = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseStaffPortal = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseFinance =
    plan === "CREATOR" || plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUsePayroll = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseAttendance = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseAutomation = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseAPI = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseStorage = true;

  // Unified Limits
  const maxOrganizations = plan === "ENTERPRISE" ? 99999 : 1;
  // Creator is a solo tier: one seat, the owner/admin themselves. It advertised three
  // seats while the product has no team features at that level, so the extra two could
  // be filled and then did nothing.
  const maxTeamMembers =
    plan === "CREATOR"
      ? 1
      : plan === "STUDIO"
        ? 10
        : plan === "GROWTH"
          ? 30
          : plan === "ENTERPRISE"
            ? 99999
            : 1;
  const maxClients = plan === "CREATOR" ? 100 : 99999;
  const maxEvents = plan === "CREATOR" ? 25 : 99999;
  // Per-plan included storage (fallback cap; the authoritative allowance is studios.storage_gb
  // via resolveStorageAllowanceMb, and the DB plans.max_storage_mb). FREE is overridden to 5 GB
  // further down. Keep in sync with INCLUDED_STORAGE_GB / the plans table.
  const maxStorageMb =
    plan === "ENTERPRISE"
      ? 99999 * 1024
      : plan === "GROWTH"
        ? 500 * 1024
        : plan === "STUDIO"
          ? 250 * 1024
          : 100 * 1024; // CREATOR + default
  const maxInvitations = plan === "STARTER" ? 1 : 99999;
  const maxAutomationRuns = plan === "GROWTH" ? 1000 : plan === "ENTERPRISE" ? 99999 : 0;
  const maxApiRequests = plan === "GROWTH" ? 10000 : plan === "ENTERPRISE" ? 99999 : 0;

  return {
    canUseCRM,
    canUseWebsiteBuilder,
    canUseInvitations,
    canUseGallery,
    canUseAI,
    canUseAIFaceScan,
    canUseClientPortal,
    canUseStaffPortal,
    canUseFinance,
    canUsePayroll,
    canUseAttendance,
    canUseAutomation,
    canUseAPI,
    canUseStorage,
    maxOrganizations,
    maxTeamMembers,
    maxClients,
    maxEvents,
    maxStorageMb,
    maxInvitations,
    maxAutomationRuns,
    maxApiRequests,
  };
}

/**
 * Resolves permissions for a user based on their current profile/org subscription.
 */
/**
 * How much storage an organization is allowed, in MB.
 *
 * `studios.storage_gb` is a purchased add-on. It is NOT NULL DEFAULT 0 and the trigger from
 * 20260808000000 creates a row for every organization, so 0 is the ordinary state and means
 * "no add-on", not "entitled to nothing". Treating 0 as a custom limit is what produced a
 * hard 402 NO_STORAGE_PLAN on every upload for any paid organization that had not bought
 * extra storage: `0 ?? planMb` is 0, because `??` only falls through on null and undefined.
 */
export function resolveStorageAllowanceMb(
  studioStorageGb: number | null | undefined,
  dbPlanMaxStorageMb: number | null | undefined,
  baseMaxStorageMb: number,
): number {
  if (typeof studioStorageGb === "number" && studioStorageGb > 0) {
    return studioStorageGb * 1024;
  }
  return dbPlanMaxStorageMb ?? baseMaxStorageMb;
}

export async function resolveUserPermissions(userId: string): Promise<UserPermissions> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;

  const { data: profile } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", userId)
    .maybeSingle();

  let userPlan = "FREE";
  let customStorageMb: number | null = null;
  let isPaid = false;
  // NULL means "no trial, never expires" — see 20260807010000_free_trial_plan.
  let trialEndsAt: string | null = null;

  if (profile?.current_organization_id) {
    const { data: org } = await admin
      .from("organizations")
      .select("plan, created_at, settings, trial_ends_at")
      .eq("id", profile.current_organization_id)
      .maybeSingle();
    if (org) {
      if (org.plan) {
        userPlan = org.plan;
      }

      const { data: studio } = await admin
        .from("studios")
        .select("storage_gb")
        .eq("id", profile.current_organization_id)
        .maybeSingle();

      // `> 0`, not `typeof === "number"`. studios.storage_gb is NOT NULL DEFAULT 0 and the
      // trigger from 20260808000000 creates a row for every organization, so the common case
      // is 0 meaning "no storage add-on purchased" — not "this studio is entitled to zero
      // bytes". The old check accepted 0 as a custom limit, and because `??` only falls
      // through on null/undefined, `customStorageMb ?? dbPlan.max_storage_mb` then resolved
      // to 0 rather than the plan's allowance. Any paid organization without an add-on got
      // maxStorageMb 0 and a 402 NO_STORAGE_PLAN on every upload; trial organizations were
      // spared only because the trial branch below overwrites the value with 5 GB.
      if (studio && typeof studio.storage_gb === "number" && studio.storage_gb > 0) {
        customStorageMb = studio.storage_gb * 1024;
      }

      isPaid = org.settings?.is_paid === true;
      trialEndsAt = org.trial_ends_at ?? null;
    }
  }

  // Normalize Plan Codes (Starter -> Creator, Premium -> Studio, Business -> Growth for legacy support)
  const upperPlan = userPlan.toUpperCase();
  let planCode = "FREE";
  if (upperPlan === "STARTER" || upperPlan === "CREATOR") {
    planCode = "CREATOR";
  } else if (upperPlan === "PREMIUM" || upperPlan === "STUDIO" || upperPlan === "PROFESSIONAL") {
    planCode = "STUDIO";
  } else if (upperPlan === "BUSINESS" || upperPlan === "GROWTH") {
    planCode = "GROWTH";
  } else {
    planCode = upperPlan;
  }

  const basePermissions = getPermissionsForPlan(planCode);

  // Attempt to fetch dynamic plan metrics from DB plans table (Task M-4)
  const { data: dbPlan } = await admin
    .from("plans")
    .select("max_team_members, max_clients, max_events, max_storage_mb")
    .eq("code", planCode)
    .maybeSingle();

  const finalMaxStorageMb = resolveStorageAllowanceMb(
    customStorageMb === null ? null : customStorageMb / 1024,
    dbPlan?.max_storage_mb,
    basePermissions.maxStorageMb,
  );

  let resolvedPermissions = basePermissions;
  if (dbPlan || customStorageMb !== null) {
    resolvedPermissions = {
      ...basePermissions,
      maxTeamMembers: dbPlan?.max_team_members ?? basePermissions.maxTeamMembers,
      maxClients: dbPlan?.max_clients ?? basePermissions.maxClients,
      maxEvents: dbPlan?.max_events ?? basePermissions.maxEvents,
      maxStorageMb: finalMaxStorageMb,
    };
  }

  // Read the real trial, not a window inferred from created_at. The old
  // `daysSinceCreation < 15` disagreed with organizations.trial_ends_at and
  // silently expired every organization older than 15 days — including the ones
  // that predate the trial and are supposed to be grandfathered forever.
  const isTrialActive = trialEndsAt === null || new Date(trialEndsAt).getTime() > Date.now();

  // Free trial logic with 5GB storage cap
  if (!isPaid) {
    if (isTrialActive) {
      // Limit storage to 5GB (5120MB) during the trial
      resolvedPermissions.maxStorageMb = 5120;
    } else {
      // Trial expired: reject all actions
      return {
        canUseCRM: false,
        canUseWebsiteBuilder: false,
        canUseInvitations: false,
        canUseGallery: false,
        canUseClientPortal: false,
        canUseStaffPortal: false,
        canUseFinance: false,
        canUsePayroll: false,
        canUseAttendance: false,
        canUseAutomation: false,
        // Was omitted when the field was added — undefined read as falsy so the deny still
        // held at runtime, but it broke the type (the whole file failed tsc). Explicit now.
        canUseAI: false,
        canUseAIFaceScan: false,
        canUseAPI: false,
        canUseStorage: false,
        maxOrganizations: 0,
        maxTeamMembers: 0,
        maxClients: 0,
        maxEvents: 0,
        maxStorageMb: 0,
        maxInvitations: 0,
        maxAutomationRuns: 0,
        maxApiRequests: 0,
      };
    }
  }

  return resolvedPermissions;
}

export const getUserPermissionsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return resolveUserPermissions(context.userId);
  });
