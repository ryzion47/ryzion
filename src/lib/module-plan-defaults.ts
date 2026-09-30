import { getPermissionsForPlan, type UserPermissions } from "./permissions";

/**
 * Module → plan capability, for the modules whose entitlement is plan-gated and
 * whose capability in getPermissionsForPlan is keyed by the *current* plan codes
 * (Creator/Studio/Growth/Enterprise).
 *
 * This is the fallback the server-side module resolver uses for its Platform
 * Default. `plan_module_defaults` is only seeded with the legacy plan codes
 * (Free/Professional/Business/Enterprise), while resolveUserModuleAccess
 * normalizes the org plan to the current codes before the lookup — so a paid plan
 * matched no rows and every module fell through to "Visible", letting
 * assertModuleAccess authorize premium serverFns above the caller's tier. Gating
 * the default by the plan's own capability closes that gap and keeps the server
 * consistent with the client sidebar (both read getPermissionsForPlan).
 *
 * Modules absent here stay Visible (base features, or gated by other means).
 * Invitation/guests/rsvp are intentionally omitted: canUseInvitations still mixes
 * legacy codes, so gating them here could wrongly lock legitimate users.
 */
export const MODULE_CODE_CAPABILITY: Record<string, keyof UserPermissions> = {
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

/**
 * The plan-aware Platform-Default state for a module: "Visible" when the plan's
 * capability allows it (or the module is not plan-gated here), else
 * "Upgrade Required". Pure — no DB — so it is unit-testable in isolation.
 */
export function platformDefaultModuleState(
  moduleCode: string,
  plan: string | null | undefined,
): "Visible" | "Upgrade Required" {
  const cap = MODULE_CODE_CAPABILITY[moduleCode];
  if (!cap) return "Visible";
  return getPermissionsForPlan(plan || "FREE")[cap] ? "Visible" : "Upgrade Required";
}
