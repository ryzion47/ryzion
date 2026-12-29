/**
 * Server-side subscription enforcement: plan caps and FREE-trial expiry.
 *
 * Server-side only, and deliberately so. QA-001 was a client-side check that
 * could be bypassed by calling the server function directly, so nothing in this
 * file has a client counterpart and no caller should re-implement it in the UI.
 * The UI may *display* what these functions return; it must never be the thing
 * that decides.
 *
 * Two independent gates:
 *
 *   assertSubscriptionActive() — has the FREE trial run out? A locked org is
 *     locked for reads as well as writes, which is why this is wired into the
 *     shared auth middleware rather than sprinkled over individual handlers.
 *
 *   assertWithinLimit() — is this org already at its cap for the thing it is
 *     about to create? Counted at the moment of creation, never trusted from
 *     the client.
 *
 * Both fail *open* on infrastructure errors (a failed count, an unreachable
 * table) and fail *closed* only on a definite answer. Locking a paying studio
 * out of its own data because one query timed out is far worse than briefly
 * allowing one extra record.
 */

import type { Database } from "@/integrations/supabase/types";

/** A row of `subscription_limits`. Mixed string and number columns, which is why
 *  the consumer below checks `typeof max === "number"` before comparing. */
type PlanLimitsRow = Database["public"]["Tables"]["subscription_limits"]["Row"];

export const TRIAL_DAYS = 14;

/** Thrown when the FREE trial has elapsed. Callers match on `code`. */
export const SUBSCRIPTION_EXPIRED = "SUBSCRIPTION_EXPIRED";
/** Thrown when a plan cap would be exceeded. */
export const LIMIT_REACHED = "LIMIT_REACHED";

export type SubscriptionError = Error & { code: string };

function subscriptionError(code: string, message: string): SubscriptionError {
  const err = new Error(message) as SubscriptionError;
  err.code = code;
  return err;
}

/** The countable resources a plan can cap. */
export type LimitedResource =
  "organizations" | "team_members" | "clients" | "events" | "storage_mb";

const LIMIT_COLUMN: Record<LimitedResource, keyof PlanLimitsRow> = {
  organizations: "max_organizations",
  team_members: "max_team_members",
  clients: "max_clients",
  events: "max_events",
  storage_mb: "max_storage_mb",
};

const RESOURCE_LABEL: Record<LimitedResource, string> = {
  organizations: "organization",
  team_members: "team member",
  clients: "client",
  events: "event",
  storage_mb: "storage",
};

export type SubscriptionState = {
  orgId: string | null;
  /** Uppercased plan code, e.g. "FREE". */
  plan: string;
  trialEndsAt: string | null;
  /** organizations.settings.is_paid — the same flag the shell and permissions read. */
  isPaid: boolean;
  /** True only for an unpaid org whose trial timestamp exists and is in the past. */
  isExpired: boolean;
  /** Invitation orgs are pay-to-publish and are never trial-locked. */
  isInvitation: boolean;
  isSuperadmin: boolean;
};

/**
 * Short-lived cache, same rationale as module-access: the auth middleware calls
 * this on every authenticated request, so an uncached lookup would add two
 * round-trips to every server function in the app.
 */
const STATE_TTL_MS = 30_000;
const stateCache = new Map<string, { at: number; value: SubscriptionState }>();

/** Drop cached state after a plan change, an upgrade or a trial extension. */
export function invalidateSubscriptionState(userId?: string) {
  if (userId) stateCache.delete(userId);
  else stateCache.clear();
}

const LIMITS_TTL_MS = 300_000;
let limitsCache: { at: number; value: Map<string, PlanLimitsRow> } | null = null;

/**
 * Plan caps from `subscription_limits`.
 *
 * A plan with no row is unlimited. Only FREE is seeded today, so CREATOR,
 * STUDIO and PREMIUM behave exactly as they did before this module existed.
 */
async function getPlanLimits(plan: string): Promise<PlanLimitsRow | null> {
  if (limitsCache && Date.now() - limitsCache.at < LIMITS_TTL_MS) {
    return limitsCache.value.get(plan) ?? null;
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("subscription_limits").select("*");

  // Fail open: an unreadable limits table must not block every create in the app.
  if (error || !data) return null;

  const map = new Map<string, PlanLimitsRow>();
  for (const row of data) map.set(String(row.plan_code).toUpperCase(), row);
  limitsCache = { at: Date.now(), value: map };
  return map.get(plan) ?? null;
}

export async function getSubscriptionState(userId: string): Promise<SubscriptionState> {
  const cached = stateCache.get(userId);
  if (cached && Date.now() - cached.at < STATE_TTL_MS) return cached.value;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin;

  const [{ data: profile }, { data: superadminRole }] = await Promise.all([
    admin.from("profiles").select("current_organization_id").eq("id", userId).maybeSingle(),
    admin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "superadmin")
      .maybeSingle(),
  ]);

  const orgId = profile?.current_organization_id ?? null;
  const { data: org } = orgId
    ? await admin
        .from("organizations")
        .select("plan, trial_ends_at, company_type, settings")
        .eq("id", orgId)
        .maybeSingle()
    : { data: null };

  const trialEndsAt = org?.trial_ends_at ?? null;
  const settings = (org?.settings ?? null) as { is_paid?: unknown } | null;
  const isPaid = settings?.is_paid === true;
  const state: SubscriptionState = {
    orgId,
    plan: String(org?.plan ?? "FREE").toUpperCase(),
    trialEndsAt,
    isPaid,
    // NULL trial_ends_at means "no trial, never expires" — every organization
    // that predates the trial has NULL and must keep working. A paid org is
    // never expired, whatever trial date is left on it: the superadmin plan
    // change used to leave the old trial date behind, and once it passed this
    // locked a paying studio out of its data while the shell (which reads
    // is_paid) still showed the workspace. Shell, permissions and this gate now
    // agree on is_paid.
    isExpired: !isPaid && trialEndsAt !== null && new Date(trialEndsAt).getTime() < Date.now(),
    isInvitation: String(org?.company_type ?? "").toLowerCase() === "invitation",
    isSuperadmin: !!superadminRole,
  };

  stateCache.set(userId, { at: Date.now(), value: state });
  return state;
}

/**
 * Throw if this user's FREE trial has elapsed.
 *
 * Exempt, by design:
 *   - superadmins, who must be able to reach a locked tenant to unlock it
 *   - invitation orgs, which are pay-to-publish and never subscription-gated
 *   - any org with a NULL trial_ends_at, i.e. everything created before this
 *   - any paid org (settings.is_paid), even if an old trial date is left on it
 */
export async function assertSubscriptionActive(userId: string): Promise<void> {
  const state = await getSubscriptionState(userId);
  if (state.isSuperadmin || state.isInvitation || !state.isExpired) return;

  throw subscriptionError(
    SUBSCRIPTION_EXPIRED,
    "Your free trial has ended. Choose a plan to restore access to your workspace.",
  );
}

/** Count what the org already has of `resource`. Null means "cannot tell". */
async function countExisting(
  state: SubscriptionState,
  userId: string,
  resource: LimitedResource,
): Promise<number | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin;
  const orgId = state.orgId;

  const head = { count: "exact" as const, head: true };

  try {
    if (resource === "organizations") {
      const { count, error } = await admin
        .from("organizations")
        .select("*", head)
        .eq("created_by", userId);
      return error ? null : (count ?? 0);
    }

    if (!orgId) return null;

    if (resource === "team_members") {
      const { count, error } = await admin
        .from("organization_members")
        .select("*", head)
        .eq("organization_id", orgId);
      return error ? null : (count ?? 0);
    }

    if (resource === "clients") {
      const { count, error } = await admin
        .from("profiles")
        .select("*", head)
        .eq("current_organization_id", orgId)
        .eq("user_type", "CLIENT");
      return error ? null : (count ?? 0);
    }

    if (resource === "events") {
      const { count, error } = await admin
        .from("projects")
        .select("*", head)
        .eq("owner_id", userId);
      return error ? null : (count ?? 0);
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Throw if creating one more `resource` would exceed the org's plan cap.
 *
 * Call immediately before the insert, never from the client. Fails open when
 * the count cannot be established, so a transient query failure degrades to
 * "allowed" rather than blocking the whole app.
 */
export async function assertWithinLimit(userId: string, resource: LimitedResource): Promise<void> {
  const state = await getSubscriptionState(userId);
  if (state.isSuperadmin || state.isInvitation) return;

  const limits = await getPlanLimits(state.plan);
  if (!limits) return; // unlimited plan, or limits unreadable

  const max = limits[LIMIT_COLUMN[resource]];
  if (typeof max !== "number" || max <= 0) return;

  const existing = await countExisting(state, userId, resource);
  if (existing === null) return; // cannot tell — fail open

  if (existing >= max) {
    const label = RESOURCE_LABEL[resource];
    throw subscriptionError(
      LIMIT_REACHED,
      `Your ${state.plan} plan allows ${max} ${label}${max === 1 ? "" : "s"}. ` +
        `Upgrade to add more.`,
    );
  }
}

/** The timestamp a trial starting now would end at. */
export function trialEndsAtFromNow(days: number = TRIAL_DAYS): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}
