/**
 * Influencer coupons — pure logic for the superadmin-issued, link-shareable codes.
 *
 * Companion to referral.ts. Same shape of rules, same reason for existing: everything that
 * decides who gets what is here so it can be unit-tested without a database, and the DB glue
 * lives in influencer-coupon.functions.ts.
 *
 * Three reward types, never more than one on one coupon:
 *   months_free        — extend the buyer's own subscription by `reward_months`.
 *   percent_off_yearly — `discount_percent` off the yearly PLAN price at checkout.
 *   fixed_price        — set the yearly PLAN price to exactly `fixed_price_inr` at checkout
 *                        (a negotiated price for a specific buyer). Yearly-only, like percent.
 *
 * The plan-only rule is the same one the referral discount follows: extra storage is added
 * to the order AFTER the discount, and the months reward moves `renews_at` only — it never
 * touches `storage_gb`. Drives 20260821000000_influencer_coupons.sql (and the fixed_price
 * follow-up), whose CHECK constraints enforce the same shape at the database.
 */

/** The reward a single coupon grants. Exactly one is configured per coupon. */
export type InfluencerRewardType = "months_free" | "percent_off_yearly" | "fixed_price";

/** Default reward sizes the admin form starts from — the two offers actually on sale. */
export const DEFAULT_COUPON_MONTHS = 2;
export const DEFAULT_COUPON_DISCOUNT_PCT = 20;

/** Bounds mirrored by influencer_coupons_reward_shape_chk in the migration. */
export const MAX_COUPON_MONTHS = 12;

// Same alphabet as referral codes — no I/O/0/1/L, because these get read off Instagram
// stories and typed by hand.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/**
 * A random influencer code like `RYZ-AK7M2Q`. Callers insert under the UNIQUE constraint on
 * `code` and retry on the rare collision, exactly as referral issuance does.
 *
 * `prefix` lets the superadmin brand a campaign (e.g. `ANJALI-4KQ7M2`); it is uppercased and
 * stripped of anything the format check would later reject.
 */
export function generateCouponCode(prefix = "RYZ"): string {
  const clean =
    String(prefix)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 12) || "RYZ";
  const buf = new Uint32Array(6);
  crypto.getRandomValues(buf);
  let body = "";
  for (let i = 0; i < 6; i++) body += ALPHABET[buf[i] % ALPHABET.length];
  return `${clean}-${body}`;
}

/** Cheap shape pre-filter before a DB lookup — same rule referral codes use, so one code
 *  field on the signup form can carry either kind. */
export function isValidCouponCodeFormat(code: string | null | undefined): boolean {
  return /^[A-Z0-9][A-Z0-9-]{3,30}$/.test(normalizeCode(code));
}

/** Codes are stored and compared uppercase and trimmed. */
export function normalizeCode(code: string | null | undefined): string {
  return String(code ?? "")
    .trim()
    .toUpperCase();
}

/** Only an annual purchase qualifies for a percent_off_yearly coupon — the same rule that
 *  gates a referral reward. Shares referral.ts's spelling tolerance. */
export function isYearlyBilling(billing: string | null | undefined): boolean {
  const b = String(billing ?? "").toLowerCase();
  return b === "yearly" || b === "annual" || b === "annually";
}

/** What a redemption attempt did, mirroring redeem_influencer_coupon()'s `reason`. */
export type CouponRejectionReason =
  "not_found" | "inactive" | "not_started" | "expired" | "yearly_only" | "cap_reached";

/** The coupon fields eligibility is decided from. Matches the table's columns. */
export interface CouponTerms {
  reward_type: InfluencerRewardType;
  reward_months: number;
  discount_percent: number;
  /** fixed_price only: the exact yearly plan price (₹) the buyer pays. */
  fixed_price_inr?: number | null;
  is_active: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  max_redemptions?: number | null;
  current_redemptions: number;
}

/**
 * Whether a coupon may be redeemed right now, for this billing period.
 *
 * This is the QUOTE-side check — it decides what price to show and charge. The authoritative
 * one is redeem_influencer_coupon() in the database, which re-runs these same rules while
 * atomically claiming a capacity slot; this function must never be the only thing standing
 * between a buyer and a discount. Returns the first failing reason so the UI can say why.
 */
export function checkCouponEligibility(
  terms: CouponTerms,
  billing: string | null | undefined,
  now: Date = new Date(),
): { ok: true } | { ok: false; reason: CouponRejectionReason } {
  if (!terms.is_active) return { ok: false, reason: "inactive" };

  const t = now.getTime();
  if (terms.starts_at) {
    const startsAt = new Date(terms.starts_at).getTime();
    // An unparseable window fails closed: never discount on a date we cannot read.
    if (!Number.isFinite(startsAt) || startsAt > t) return { ok: false, reason: "not_started" };
  }
  if (terms.ends_at) {
    const endsAt = new Date(terms.ends_at).getTime();
    if (!Number.isFinite(endsAt) || endsAt < t) return { ok: false, reason: "expired" };
  }

  if (
    (terms.reward_type === "percent_off_yearly" || terms.reward_type === "fixed_price") &&
    !isYearlyBilling(billing)
  ) {
    return { ok: false, reason: "yearly_only" };
  }

  if (
    terms.max_redemptions != null &&
    Math.max(0, terms.current_redemptions) >= terms.max_redemptions
  ) {
    return { ok: false, reason: "cap_reached" };
  }

  return { ok: true };
}

/**
 * The discounted PLAN price and the ₹ saved. Storage is not passed in and must not be —
 * callers add it to the order after this returns, at full price.
 *
 * Applied on top of whatever resolvePromotion already worked out (founder price, annual
 * discount), which is how the referee discount composes too.
 */
export function applyCouponDiscount(
  planPayable: number,
  discountPercent: number,
): { price: number; discount: number } {
  const pct = Math.min(100, Math.max(0, Math.round(discountPercent)));
  if (!(planPayable > 0) || pct === 0) return { price: planPayable, discount: 0 };
  const price = Math.max(0, Math.round(planPayable * (1 - pct / 100)));
  return { price, discount: Math.max(0, planPayable - price) };
}

/**
 * Set the PLAN price to a fixed amount, returning that price and the ₹ saved versus what the
 * plan would otherwise cost. Never charges MORE than the plan on its own: if the target is at
 * or above `planPayable` it applies no discount (price = planPayable), so a mis-set high value
 * can't surcharge a buyer. Storage is added by the caller afterwards, at full price — exactly
 * like applyCouponDiscount.
 */
export function applyFixedPrice(
  planPayable: number,
  fixedPriceInr: number,
): { price: number; discount: number } {
  if (!(planPayable > 0)) return { price: planPayable, discount: 0 };
  const target = Math.max(0, Math.round(Number(fixedPriceInr) || 0));
  const price = Math.min(planPayable, target);
  return { price, discount: Math.max(0, planPayable - price) };
}

/** Free months a coupon grants a buyer — 0 unless it is a months_free coupon. Clamped to the
 *  same 1..12 band the DB constraint enforces, so a hand-edited row cannot grant a decade. */
export function couponMonths(terms: Pick<CouponTerms, "reward_type" | "reward_months">): number {
  if (terms.reward_type !== "months_free") return 0;
  const m = Math.floor(Number(terms.reward_months ?? 0));
  if (!Number.isFinite(m) || m <= 0) return 0;
  return Math.min(MAX_COUPON_MONTHS, m);
}

/** Redemptions still available. `null` max means uncapped, reported as `null`. */
export function redemptionsRemaining(
  maxRedemptions: number | null | undefined,
  currentRedemptions: number | null | undefined,
): number | null {
  if (maxRedemptions == null) return null;
  return Math.max(0, maxRedemptions - Math.max(0, Number(currentRedemptions ?? 0)));
}

/** A one-line, human summary of the offer for the admin list. */
export function describeCouponReward(
  terms: Pick<
    CouponTerms,
    "reward_type" | "reward_months" | "discount_percent" | "fixed_price_inr"
  >,
): string {
  if (terms.reward_type === "months_free") return `${couponMonths(terms)} months free`;
  if (terms.reward_type === "fixed_price") {
    return `Final price ₹${Math.max(0, Math.round(Number(terms.fixed_price_inr ?? 0)))} (yearly plan)`;
  }
  return `${terms.discount_percent}% off yearly plan`;
}
