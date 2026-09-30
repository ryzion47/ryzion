import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getPermissionsForPlan, type UserPermissions } from "./permissions";

/**
 * Module → plan capability, for the modules whose entitlement is plan-gated and
 * whose capability in getPermissionsForPlan is keyed by the *current* plan codes
 * (Creator/Studio/Growth/Enterprise). Used as the Platform-Default fallback so a
 * paid plan is gated even though `plan_module_defaults` is only seeded with the
 * legacy codes (Free/Professional/Business/Enterprise) and therefore returns no
 * rows for a normalized Studio/Growth/Creator lookup. Modules absent here stay
 * Visible by default (base features, or gated by other means). Invitation/guests/
 * rsvp are intentionally omitted: canUseInvitations still mixes legacy codes, so
 * gating them here could wrongly lock legitimate users.
 */
const MODULE_CODE_CAPABILITY: Record<string, keyof UserPermissions> = {
  crm: "canUseCRM",
  clients: "canUseClientPortal",
  "client-portal": "canUseClientPortal",
  gallery: "canUseGallery",
  builder: "canUseWebsiteBuilder",
  "website-builder": "canUseWebsiteBuilder",
  ai: "canUseAI",
  finance: "canUseFinance",
  team: "canUseStaffPortal",
};

/** The caller's own RLS-scoped client, as the auth middleware supplies it on
 *  `context.supabase` — deliberately not the service-role client. */
type RequestScopedClient = SupabaseClient<Database>;

/**
 * `profiles.disabled_modules` is a `Json` column, so the generated type is
 * `Json`, not `string[]`. The old code read it straight into a `string[]` under
 * a file-level `any` disable and would have happily carried a number or an
 * object into the module resolver. Narrow it once, here.
 */
function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

export type ModuleState =
  | "Visible"
  | "Hidden"
  | "Disabled"
  | "Read Only"
  | "Upgrade Required"
  | "Coming Soon"
  | "Beta"
  | "Internal";

export type ResolutionLevel =
  | "Platform Default"
  | "Subscription Plan"
  | "Studio Override"
  | "Role Override"
  | "User Override"
  | "Manual Override";

export type ResolvedModulePermission = {
  module_code: string;
  state: ModuleState;
  isAllowed: boolean;
  isRendered: boolean;
  resolvedLevel: ResolutionLevel;
  reason?: string;
};

export const ALL_MODULE_CODES = [
  "dashboard",
  "crm",
  "clients",
  "projects",
  "calendar",
  "tasks",
  "gallery",
  "builder",
  "invitation",
  "guests",
  "ai",
  "finance",
  "team",
  "analytics",
  "storage",
  "marketplace",
  "vendors",
  "settings",
  "admin",
  "client-portal",
  "website-builder",
  "templates",
  "rsvp",
  "reports",
  "marketing",
];

async function assertSuperAdmin(context: {
  supabase: RequestScopedClient;
  userId: string;
  realUserId?: string;
}) {
  const checkUserId = context.realUserId || context.userId;
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: checkUserId,
    _role: "superadmin",
  });
  if (error || !data) {
    throw new Error("Forbidden — Platform Administration access required");
  }
}

/* ───────────────────────────────────────────────────────────── 1. Core Resolver Engine */

/**
 * Short-lived cache for module resolution.
 *
 * A full resolve costs 7 queries. Enforcement points call it on every request,
 * so without this, gating a module would add 7 round-trips per call. A 30s TTL
 * keeps entitlement changes near-real-time while collapsing repeat lookups
 * within a single user's burst of requests.
 */
const RESOLVE_TTL_MS = 30_000;
const resolveCache = new Map<
  string,
  { at: number; value: Record<string, ResolvedModulePermission> }
>();

/** Drop a user's cached resolution after an override changes. */
export function invalidateModuleAccess(userId?: string) {
  if (userId) resolveCache.delete(userId);
  else resolveCache.clear();
}

export async function resolveUserModuleAccess(
  userId: string,
): Promise<Record<string, ResolvedModulePermission>> {
  const cached = resolveCache.get(userId);
  if (cached && Date.now() - cached.at < RESOLVE_TTL_MS) return cached.value;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin;

  // 1. Fetch User Profile and Roles
  const [{ data: profile }, { data: userRoles }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", userId).maybeSingle(),
    admin.from("user_roles").select("role").eq("user_id", userId),
  ]);

  const orgId = profile?.current_organization_id;

  // Was an untyped `Promise<any>[]` built by pushing, which erased the row types
  // of both results. Two entries, so a tuple says the same thing and keeps them.
  // The second is the historical fallback: studios scoped by owner email.
  const [{ data: org }, { data: studio }] = await Promise.all([
    orgId
      ? admin.from("organizations").select("*").eq("id", orgId).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("studios")
      .select("*")
      .eq("owner_email", profile?.email || "")
      .maybeSingle(),
  ]);

  let userPlan = org?.plan || studio?.plan || "FREE";
  // Normalize legacy plans for backward compatibility
  const upperPlan = userPlan.toUpperCase();
  if (upperPlan === "STARTER" || upperPlan === "CREATOR") {
    userPlan = "CREATOR";
  } else if (upperPlan === "PROFESSIONAL" || upperPlan === "STUDIO") {
    userPlan = "STUDIO";
  } else if (upperPlan === "BUSINESS" || upperPlan === "GROWTH") {
    userPlan = "GROWTH";
  } else {
    userPlan = upperPlan;
  }
  const userRole = userRoles?.[0]?.role || "member";
  const studioId = orgId || studio?.id || null;

  // 2. Fetch Overrides Across All 6 Levels
  const [
    { data: planDefaults },
    { data: studioOverrides },
    { data: roleOverrides },
    { data: userOverrides },
    { data: manualOverrides },
  ] = await Promise.all([
    admin.from("plan_module_defaults").select("*").eq("plan", userPlan),
    studioId
      ? admin.from("studio_module_overrides").select("*").eq("studio_id", studioId)
      : Promise.resolve({ data: [] }),
    admin.from("role_module_overrides").select("*").eq("role", userRole),
    admin.from("user_module_overrides").select("*").eq("user_id", userId),
    admin
      .from("manual_module_overrides")
      .select("*")
      .or(
        `target_id.eq.${userId},target_id.eq.${studioId || "00000000-0000-0000-0000-000000000000"}`,
      ),
  ]);

  // Index maps for lookup
  const planMap = new Map<string, string>();
  (planDefaults || []).forEach((d) => planMap.set(d.module_code, d.state));

  const studioMap = new Map<string, string>();
  (studioOverrides || []).forEach((d) => studioMap.set(d.module_code, d.state));

  const roleMap = new Map<string, string>();
  (roleOverrides || []).forEach((d) => roleMap.set(d.module_code, d.state));

  const userMap = new Map<string, string>();
  (userOverrides || []).forEach((d) => userMap.set(d.module_code, d.state));

  const manualMap = new Map<string, { state: string; reason: string }>();
  (manualOverrides || []).forEach((d) =>
    manualMap.set(d.module_code, { state: d.state, reason: d.reason }),
  );

  // Legacy profile disabled_modules check fallback
  const disabledSet = new Set(toStringArray(profile?.disabled_modules));

  const result: Record<string, ResolvedModulePermission> = {};

  // Plan capabilities from the code source of truth, used to gate the Platform
  // Default. Without this, paid plans (Studio/Growth/Creator) resolved every
  // module to Visible — `plan_module_defaults` has no rows for the new plan codes
  // — so assertModuleAccess allowed premium serverFns above the caller's tier.
  const planPerms = getPermissionsForPlan(userPlan);

  for (const code of ALL_MODULE_CODES) {
    let state: ModuleState = "Visible";
    let resolvedLevel: ResolutionLevel = "Platform Default";
    let reason: string | undefined = undefined;

    // Level 1: Platform Default — gated by the plan's capability where known.
    const cap = MODULE_CODE_CAPABILITY[code];
    state = cap && !planPerms[cap] ? "Upgrade Required" : "Visible";
    resolvedLevel = "Platform Default";

    // Level 2: Subscription Plan
    if (planMap.has(code)) {
      state = planMap.get(code) as ModuleState;
      resolvedLevel = "Subscription Plan";
    }

    // Level 3: Studio Override
    if (studioMap.has(code)) {
      state = studioMap.get(code) as ModuleState;
      resolvedLevel = "Studio Override";
    }

    // Level 4: Role Override
    if (roleMap.has(code)) {
      state = roleMap.get(code) as ModuleState;
      resolvedLevel = "Role Override";
    }

    // Level 5: User Override / Legacy profile disabled_modules
    if (userMap.has(code)) {
      state = userMap.get(code) as ModuleState;
      resolvedLevel = "User Override";
    } else if (disabledSet.has(code)) {
      state = "Hidden";
      resolvedLevel = "User Override";
    }

    // Level 6: Manual Module Visibility Override (Highest Priority Always Wins)
    if (manualMap.has(code)) {
      const m = manualMap.get(code)!;
      state = m.state as ModuleState;
      resolvedLevel = "Manual Override";
      reason = m.reason;
    }

    const isAllowed = state === "Visible" || state === "Read Only" || state === "Beta";
    const isRendered = state !== "Hidden" && state !== "Internal" && state !== "Disabled";

    result[code] = {
      module_code: code,
      state,
      isAllowed,
      isRendered,
      resolvedLevel,
      reason,
    };
  }

  resolveCache.set(userId, { at: Date.now(), value: result });
  return result;
}

/* ───────────────────────────────────────────────────────────── 2. Server Security Middleware Guard */

export async function assertModuleAccess(
  userId: string,
  moduleCode: string,
): Promise<ResolvedModulePermission> {
  const resolved = await resolveUserModuleAccess(userId);
  const perm = resolved[moduleCode];
  if (!perm || !perm.isAllowed) {
    throw new Error(
      `Forbidden — Access to module '${moduleCode}' is restricted (${perm?.state || "Hidden"})`,
    );
  }
  return perm;
}

/* ───────────────────────────────────────────────────────────── 3. Server Functions Exports */

export const getResolvedUserModules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { userId?: string }) => data)
  .handler(async ({ data, context }) => {
    const targetUserId = data?.userId || context.userId;
    // Resolving another user's modules discloses their plan, role and overrides,
    // so only a superadmin may target someone other than themselves.
    if (targetUserId !== context.userId) {
      await assertSuperAdmin(context);
    }
    return resolveUserModuleAccess(targetUserId);
  });

export const setManualModuleOverride = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: {
      targetId: string;
      targetType: "user" | "studio";
      moduleCode: string;
      state: ModuleState;
      reason: string;
    }) => {
      if (!data?.targetId || !data?.moduleCode || !data?.state || !data?.reason) {
        throw new Error("Target ID, Module Code, State, and mandatory Reason required");
      }
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin;

    // Fetch Old State for Audit Log
    const { data: oldRow } = await admin
      .from("manual_module_overrides")
      .select("state")
      .eq("target_id", data.targetId)
      .eq("module_code", data.moduleCode)
      .maybeSingle();

    const oldState = oldRow?.state || "None";

    // 1. Upsert Manual Override
    await admin.from("manual_module_overrides").upsert(
      {
        target_id: data.targetId,
        target_type: data.targetType,
        module_code: data.moduleCode,
        state: data.state,
        is_forced: true,
        reason: data.reason,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "target_id,target_type,module_code" },
    );

    // Also update legacy profile disabled_modules if user
    if (data.targetType === "user") {
      const { data: profile } = await admin
        .from("profiles")
        .select("disabled_modules")
        .eq("id", data.targetId)
        .maybeSingle();
      const currentDisabled: string[] = toStringArray(profile?.disabled_modules);
      let updatedDisabled: string[];
      if (data.state === "Hidden" || data.state === "Disabled") {
        updatedDisabled = Array.from(new Set([...currentDisabled, data.moduleCode]));
      } else {
        updatedDisabled = currentDisabled.filter((c) => c !== data.moduleCode);
      }
      await admin
        .from("profiles")
        .update({ disabled_modules: updatedDisabled })
        .eq("id", data.targetId);
    }

    // 2. Module Audit Event
    await admin.from("module_audit_events").insert({
      admin_id: context.userId,
      target_id: data.targetType === "user" ? data.targetId : null,
      module_code: data.moduleCode,
      old_state: oldState,
      new_state: data.state,
      reason: data.reason,
    });

    // 3. User Notification
    if (data.targetType === "user") {
      const actionText =
        data.state === "Visible" || data.state === "Beta" ? "GRANTED" : "REVOKED / RESTRICTED";
      await admin.from("notifications").insert({
        user_id: data.targetId,
        title: `Module Access ${actionText}: ${data.moduleCode.toUpperCase()}`,
        message: `Your access to the ${data.moduleCode} module has been updated to '${data.state}'. Reason: ${data.reason}`,
        type: "module_visibility",
      });
    }

    // Override just changed — do not serve the stale resolution for up to 30s.
    invalidateModuleAccess(data.targetType === "user" ? data.targetId : undefined);

    return { ok: true, moduleCode: data.moduleCode, state: data.state };
  });

export const setPlanModuleDefault = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { plan: string; moduleCode: string; state: ModuleState }) => {
    if (!data?.plan || !data?.moduleCode || !data?.state) {
      throw new Error("Plan, Module Code, and State required");
    }
    return data;
  })
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin;

    await admin.from("plan_module_defaults").upsert(
      {
        plan: data.plan,
        module_code: data.moduleCode,
        state: data.state,
      },
      { onConflict: "plan,module_code" },
    );

    // Plan defaults affect every user on that plan.
    invalidateModuleAccess();

    return { ok: true };
  });
