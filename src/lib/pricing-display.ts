/**
 * One way to turn pricing rows into plan cards.
 *
 * Two surfaces show the business plans — the public /pricing page and Settings →
 * Billing & plan — and until now each had its own copy of the numbers. The in-app
 * copy was hand-written JSX and had drifted a long way: ₹374 struck from ₹599 with
 * "3 Team Seats" and "Bring Your Own Storage", while the config said ₹998 struck
 * from ₹1,098 with 1 seat and 500 GB included. Both now render from here.
 */

import { BUSINESS_PLANS, type BusinessPlanConfig } from "./pricing.config";

/** A row of public.plans as getPublicPricingData returns it. */
export interface DbPlanRow {
  code: string;
  name?: string | null;
  headline?: string | null;
  price_monthly?: number | null;
  offer_price_monthly?: number | null;
  storage_included_gb?: number | null;
  max_team_members?: number | null;
  features?: unknown;
}

/**
 * Overlay the database's pricing rows onto the compiled-in plan definitions.
 *
 * The config is the floor, not a default that the DB fully replaces: marketing copy
 * (headline, features) falls through to it whenever the row leaves that column empty,
 * so the text keeps exactly one home. Only numbers the Control Center edits win.
 *
 * `offerLive` must be the server's verdict, not the caller's guess — it decides
 * whether offer_price_monthly or the list price is shown, and the same value governs
 * what the billing paths actually charge.
 */
export function mergeBusinessPlans(
  dbPlans: DbPlanRow[] | null | undefined,
  offerLive: boolean,
): BusinessPlanConfig[] {
  if (!dbPlans || dbPlans.length === 0) return BUSINESS_PLANS;

  return BUSINESS_PLANS.map((plan) => {
    const dbMatch = dbPlans.find((p) => p.code?.toLowerCase() === plan.id.toLowerCase());
    if (!dbMatch) return plan;

    // Only use offer pricing when the offer is live; otherwise the regular price.
    const effectivePrice =
      offerLive && dbMatch.offer_price_monthly !== undefined && dbMatch.offer_price_monthly !== null
        ? dbMatch.offer_price_monthly
        : (dbMatch.price_monthly ?? plan.priceMonthly);

    const storageGb = dbMatch.storage_included_gb;
    const seats = dbMatch.max_team_members;

    return {
      ...plan,
      name: dbMatch.name || plan.name,
      description: dbMatch.headline || plan.description,
      priceMonthly: effectivePrice,
      storageGb: storageGb || plan.storageGb,
      // Sentinel and singular cases are spelled out so a row seeded to match
      // pricing.config renders the same copy the static fallback does. Deriving
      // naively produced "1 Team Members" and "99999 GB Included".
      storageDesc:
        storageGb && storageGb >= 99999
          ? "Unlimited Storage (Custom)"
          : storageGb
            ? `${storageGb} GB Included`
            : plan.storageDesc,
      limits: {
        ...plan.limits,
        team:
          seats && seats >= 999
            ? "Unlimited Team Seats"
            : seats === 1
              ? "1 Team Member (Admin)"
              : seats
                ? `${seats} Team Members`
                : plan.limits.team,
      },
      features:
        Array.isArray(dbMatch.features) && dbMatch.features.length > 0
          ? (dbMatch.features as string[])
          : plan.features,
    };
  });
}
