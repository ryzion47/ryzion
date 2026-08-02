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
  const canUseInvitations = plan === "STARTER" || plan === "PREMIUM" || plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseGallery = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseClientPortal = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseStaffPortal = plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseFinance = plan === "CREATOR" || plan === "STUDIO" || plan === "GROWTH" || plan === "ENTERPRISE";
  const canUsePayroll = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseAttendance = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseAutomation = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseAPI = plan === "GROWTH" || plan === "ENTERPRISE";
  const canUseStorage = true;

  // Unified Limits
  const maxOrganizations = plan === "ENTERPRISE" ? 99999 : 1;
  const maxTeamMembers = plan === "CREATOR" ? 3 : plan === "STUDIO" ? 10 : plan === "GROWTH" ? 30 : plan === "ENTERPRISE" ? 99999 : 1;
  const maxClients = plan === "CREATOR" ? 100 : 99999;
  const maxEvents = plan === "CREATOR" ? 25 : 99999;
  const maxStorageMb = plan === "ENTERPRISE" ? 99999 * 1024 : 10240; // 10 GB default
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

  if (profile?.current_organization_id) {
    const { data: org } = await admin
      .from("organizations")
      .select("plan, storage_gb, max_storage_mb")
      .eq("id", profile.current_organization_id)
      .maybeSingle();
    if (org?.plan) {
      userPlan = org.plan;
    }
    if (typeof org?.storage_gb === "number") {
      customStorageMb = org.storage_gb * 1024;
    } else if (typeof org?.max_storage_mb === "number") {
      customStorageMb = org.max_storage_mb;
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

  const finalMaxStorageMb = customStorageMb ?? (dbPlan?.max_storage_mb ?? basePermissions.maxStorageMb);

  if (dbPlan || customStorageMb !== null) {
    return {
      ...basePermissions,
      maxTeamMembers: dbPlan?.max_team_members ?? basePermissions.maxTeamMembers,
      maxClients: dbPlan?.max_clients ?? basePermissions.maxClients,
      maxEvents: dbPlan?.max_events ?? basePermissions.maxEvents,
      maxStorageMb: finalMaxStorageMb,
    };
  }

  return basePermissions;
}

export const getUserPermissionsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return resolveUserPermissions(context.userId);
  });
