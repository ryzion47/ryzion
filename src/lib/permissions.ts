import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface UserPermissions {
  canUseCRM: boolean;
  canUseWebsiteBuilder: boolean;
  canUseInvitations: boolean;
  canUseGallery: boolean;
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
  const maxTeamMembers =
    plan === "CREATOR"
      ? 3
      : plan === "STUDIO"
        ? 10
        : plan === "GROWTH"
          ? 30
          : plan === "ENTERPRISE"
            ? 99999
            : 1;
  const maxClients = plan === "CREATOR" ? 100 : 99999;
  const maxEvents = plan === "CREATOR" ? 25 : 99999;
  const maxStorageMb = plan === "ENTERPRISE" ? 99999 * 1024 : 500 * 1024; // 500 GB default
  const maxInvitations = plan === "STARTER" ? 1 : 99999;
  const maxAutomationRuns = plan === "GROWTH" ? 1000 : plan === "ENTERPRISE" ? 99999 : 0;
  const maxApiRequests = plan === "GROWTH" ? 10000 : plan === "ENTERPRISE" ? 99999 : 0;

  return {
    canUseCRM,
    canUseWebsiteBuilder,
    canUseInvitations,
    canUseGallery,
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
  let daysSinceCreation = 0;

  if (profile?.current_organization_id) {
    const { data: org } = await admin
      .from("organizations")
      .select("plan, created_at, settings")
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

      if (studio && typeof studio.storage_gb === "number") {
        customStorageMb = studio.storage_gb * 1024;
      }

      isPaid = org.settings?.is_paid === true;
      const createdAtTime = org.created_at ? new Date(org.created_at).getTime() : Date.now();
      daysSinceCreation = (Date.now() - createdAtTime) / (1000 * 60 * 60 * 24);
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

  const finalMaxStorageMb =
    customStorageMb ?? dbPlan?.max_storage_mb ?? basePermissions.maxStorageMb;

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

  const isTrialActive = daysSinceCreation < 15;

  // 15-day free trial logic with 5GB storage cap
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
