import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  applyCouponDiscount,
  applyFixedPrice,
  checkCouponEligibility,
  couponMonths,
  isValidCouponCodeFormat,
  normalizeCode,
  type CouponRejectionReason,
  type CouponTerms,
  type InfluencerRewardType,
} from "@/lib/influencer-coupon";
import { addMonths } from "@/lib/referral";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Influencer coupons — the DB glue for the superadmin-issued codes.
 *
 * Split the way the referral system is: the quote path (`quoteInfluencerCoupon`) decides what
 * to SHOW and CHARGE, and the redeem path (`redeemInfluencerCoupon`) is what actually
 * consumes a capacity slot. They are deliberately different calls — creating a Razorpay order
 * must not burn one of the "first 100" slots for a customer who then abandons checkout, so
 * only the post-payment completion redeems.
 *
 * Every write is service-role (supabaseAdmin) or a SECURITY DEFINER function, and the cap is
 * enforced inside `redeem_influencer_coupon()` by a conditional UPDATE — the app cannot grant
 * a discount or a free month that the database has not authorised.
 */

/** The coupon columns eligibility and pricing are decided from. */
const COUPON_COLUMNS =
  "id, code, label, reward_type, reward_months, discount_percent, fixed_price_inr, is_active, starts_at, ends_at, max_redemptions, current_redemptions";

export interface ResolvedCoupon extends CouponTerms {
  id: string;
  code: string;
  label: string;
}

/**
 * Look a code up as an influencer coupon. Returns null for anything that isn't one — which is
 * how the signup code field falls through to the referral resolver.
 */
export async function resolveInfluencerCoupon(
  admin: any,
  code: string | null | undefined,
): Promise<ResolvedCoupon | null> {
  const c = normalizeCode(code);
  if (!isValidCouponCodeFormat(c)) return null;
  const { data } = await admin
    .from("influencer_coupons")
    .select(COUPON_COLUMNS)
    .eq("code", c)
    .maybeSingle();
  return (data as ResolvedCoupon) ?? null;
}

/** What the signup path needs to price an order carrying a coupon code. */
export interface CouponQuote {
  applied: boolean;
  couponId: string | null;
  code: string | null;
  label: string | null;
  rewardType: InfluencerRewardType | null;
  /** ₹ off the PLAN price. Always 0 for a months_free coupon. */
  discount: number;
  /** Free months the buyer will be granted at completion. 0 for a percent coupon. */
  months: number;
  /** The plan price after the discount. Storage is added by the caller, at full price. */
  planPrice: number;
  reason: CouponRejectionReason | null;
}

const NO_COUPON = (planPayable: number): CouponQuote => ({
  applied: false,
  couponId: null,
  code: null,
  label: null,
  rewardType: null,
  discount: 0,
  months: 0,
  planPrice: planPayable,
  reason: null,
});

/**
 * Price an order against a coupon code WITHOUT consuming a redemption.
 *
 * `planPayable` must be the plan price only — whatever resolvePromotion returned. The
 * discount composes on top of it exactly as the referee discount does, and storage stays out
 * of it entirely.
 *
 * A months_free coupon returns `discount: 0`: it changes nothing about what the buyer pays
 * today, only what they get. The eligibility check here is advisory (it decides the quote);
 * the binding one runs in the database at redemption.
 */
export async function quoteInfluencerCoupon(
  admin: any,
  args: { code: string | null | undefined; billing: string; planPayable: number },
): Promise<CouponQuote> {
  const coupon = await resolveInfluencerCoupon(admin, args.code);
  if (!coupon) return NO_COUPON(args.planPayable);

  const base = {
    couponId: coupon.id,
    code: coupon.code,
    label: coupon.label,
    rewardType: coupon.reward_type,
  };

  const eligible = checkCouponEligibility(coupon, args.billing);
  if (!eligible.ok) {
    return { ...NO_COUPON(args.planPayable), ...base, reason: eligible.reason };
  }

  if (coupon.reward_type === "months_free") {
    return {
      ...base,
      applied: true,
      discount: 0,
      months: couponMonths(coupon),
      planPrice: args.planPayable,
      reason: null,
    };
  }

  const { price, discount } =
    coupon.reward_type === "fixed_price"
      ? applyFixedPrice(args.planPayable, Number(coupon.fixed_price_inr ?? 0))
      : applyCouponDiscount(args.planPayable, coupon.discount_percent);
  return { ...base, applied: true, discount, months: 0, planPrice: price, reason: null };
}

/** The outcome of a redemption attempt, straight from the database function. */
export interface CouponRedemption {
  redeemed: boolean;
  reason: string;
  couponId: string | null;
  rewardType: InfluencerRewardType | null;
  months: number;
  discountPercent: number;
}

/**
 * Consume a redemption slot. This is the authoritative call: the cap, the window, the active
 * flag and the yearly-only rule are all re-checked inside `redeem_influencer_coupon()` while
 * it claims the slot in a single conditional UPDATE, so two buyers racing for the last of
 * "first 100" cannot both win it.
 *
 * Idempotent per buyer — a retried completion returns `already_redeemed` with the same reward
 * and consumes nothing further.
 */
export async function redeemInfluencerCoupon(
  admin: any,
  args: {
    code: string;
    userId: string;
    orgId: string | null;
    plan: string;
    billing: string;
    planAmount: number;
  },
): Promise<CouponRedemption> {
  const { data, error } = await admin.rpc("redeem_influencer_coupon", {
    p_code: normalizeCode(args.code),
    p_user_id: args.userId,
    p_org_id: args.orgId,
    p_plan: args.plan,
    p_billing: args.billing,
    p_amount: args.planAmount,
  });
  if (error) {
    // A coupon that cannot be redeemed must never fail a paid signup — the customer has
    // already been charged by the time this runs. Fail closed on the reward instead.
    console.error("[influencer-coupon] redeem failed:", error.message);
    return {
      redeemed: false,
      reason: "error",
      couponId: null,
      rewardType: null,
      months: 0,
      discountPercent: 0,
    };
  }
  const row = Array.isArray(data) ? data[0] : data;
  return {
    redeemed: !!row?.redeemed,
    reason: String(row?.reason ?? "unknown"),
    // `out_coupon_id`, not `coupon_id` — see the migration: a RETURNS TABLE column named
    // coupon_id makes the function's own INSERT ambiguous and fails at runtime.
    couponId: row?.out_coupon_id ?? null,
    rewardType: (row?.reward_type as InfluencerRewardType) ?? null,
    months: Number(row?.reward_months ?? 0),
    discountPercent: Number(row?.discount_percent ?? 0),
  };
}

/**
 * Record a coupon's free-months grant in referral_rewards_log.
 *
 * The redemptions table is the coupon's own ledger, but every extension of a subscription
 * lands here too so there stays exactly ONE audit trail for "who got free time and why" —
 * the same table the referral worker and the clawback write to. `referral_id` is null
 * because no referral is involved; `recipient_role` names the source.
 *
 * Non-fatal by design: the months have already been applied to the subscription by the time
 * this runs, and a failed log row must not fail a paid signup.
 */
export async function logCouponMonthsGrant(
  admin: any,
  args: {
    userId: string;
    orgId: string;
    plan: string;
    months: number;
    oldRenewsAt: string;
    newRenewsAt: string;
    /** Who/what earned the months. Defaults to a coupon; the referral path passes "referee". */
    recipientRole?: string;
  },
): Promise<void> {
  if (!(args.months > 0)) return;
  const { error } = await admin.from("referral_rewards_log").insert({
    referral_id: null,
    recipient_user_id: args.userId,
    recipient_org_id: args.orgId,
    recipient_role: args.recipientRole ?? "influencer_coupon",
    plan_at_reward: args.plan,
    months_added: args.months,
    old_renews_at: args.oldRenewsAt,
    new_renews_at: args.newRenewsAt,
  });
  if (error) console.error("[influencer-coupon] reward log failed:", error.message);
}

/** Extend an ISO renewal date by a coupon's free months. Thin alias over the referral helper
 *  so both reward paths compute time the same way. */
export function extendRenewalByMonths(renewsAt: string, months: number): string {
  return months > 0 ? addMonths(renewsAt, months) : renewsAt;
}

/**
 * Public click counter for a shared /r/:code link.
 *
 * Unauthenticated on purpose — the whole point is that a stranger taps an influencer's link.
 * It routes through `bump_share_code_click()`, which bumps an influencer coupon or, failing
 * that, a user's referral code, and reports only which kind matched. It never leaks the
 * coupon's terms, and an unknown code is indistinguishable from a real one, so the endpoint
 * cannot be used to enumerate live codes.
 */
export const trackShareCodeClick = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ code: z.string().trim().max(64) }).parse(d))
  .handler(async ({ data }) => {
    const code = normalizeCode(data.code);
    if (!isValidCouponCodeFormat(code)) return { kind: "none" as const };
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: rows, error } = await (supabaseAdmin as any).rpc("bump_share_code_click", {
        p_code: code,
      });
      if (error) {
        console.warn("[influencer-coupon] click bump failed:", error.message);
        return { kind: "none" as const };
      }
      const row = Array.isArray(rows) ? rows[0] : rows;
      return { kind: String(row?.kind ?? "none") };
    } catch (err) {
      // A counter is analytics. It must never stop the visitor reaching /signup.
      console.warn("[influencer-coupon] click bump threw:", (err as Error).message);
      return { kind: "none" as const };
    }
  });
