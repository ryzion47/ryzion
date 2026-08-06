/**
 * Server-only helper to fetch active promotions from the DB.
 *
 * Cached in-memory for 60 seconds to keep hot paths (checkout, banner render)
 * fast without hammering Postgres.
 *
 * Consumers pass the returned array to `resolvePromotion()` so pricing is
 * always computed off the freshest live campaigns instead of the hardcoded
 * fallback list.
 */

import type { Promotion } from "./promotion";

type CacheEntry = { at: number; data: Promotion[] };
let _cache: CacheEntry | null = null;
const TTL_MS = 60_000;

export async function fetchActivePromotionsFromDb(): Promise<Promotion[]> {
  const now = Date.now();
  if (_cache && now - _cache.at < TTL_MS) return _cache.data;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const nowIso = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from("promotions")
    .select(
      "id, campaign_name, slug, type, status, applies_to, pricing_scope, discount_type, discount_value, custom_price, founder_limit, current_claims, start_date, end_date, annual_discount, allow_price_lock, price_lock_months, show_banner, show_countdown, show_badge, priority",
    )
    .eq("status", "active")
    .or(`start_date.is.null,start_date.lte.${nowIso}`)
    .or(`end_date.is.null,end_date.gte.${nowIso}`);

  if (error) {
    console.warn("[promotion.server] fetch failed, falling back to hardcoded:", error.message);
    const { ACTIVE_PROMOTIONS } = await import("./promotion");
    return ACTIVE_PROMOTIONS;
  }
  // Filter cap-reached founder promos out
  const active = (data ?? []).filter((p) => {
    if (p.type === "founder_member" && p.founder_limit != null) {
      return (p.current_claims ?? 0) < p.founder_limit;
    }
    return true;
  }) as unknown as Promotion[];

  _cache = { at: now, data: active };
  return active;
}

/** Force-invalidate the cache (call after a claim bump so subsequent checkouts see the fresh count). */
export function invalidateActivePromotionsCache() {
  _cache = null;
}

/**
 * Atomically increment `current_claims` on a promotion. Uses the
 * `bump_founder_claim` PL/pgSQL function so cap enforcement is race-safe.
 * Returns { capReached: true } if the promo cap was already hit before the bump.
 */
export async function bumpFounderClaim(slug: string): Promise<{
  currentClaims: number;
  founderLimit: number | null;
  capReached: boolean;
}> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("bump_founder_claim", {
    promo_slug: slug,
  });
  invalidateActivePromotionsCache();
  if (error) {
    console.error("[promotion.server] bump failed:", error.message);
    return { currentClaims: 0, founderLimit: null, capReached: true };
  }
  const row = Array.isArray(data) ? data[0] : data;
  return {
    currentClaims: row?.current_claims ?? 0,
    founderLimit: row?.founder_limit ?? null,
    capReached: row?.cap_reached ?? false,
  };
}
