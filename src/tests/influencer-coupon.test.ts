import { describe, it, expect } from "vitest";
import {
  applyCouponDiscount,
  applyFixedPrice,
  checkCouponEligibility,
  couponMonths,
  describeCouponReward,
  generateCouponCode,
  isValidCouponCodeFormat,
  isYearlyBilling,
  normalizeCode,
  redemptionsRemaining,
  type CouponTerms,
} from "../lib/influencer-coupon";

/**
 * Influencer coupon rules.
 *
 * These lock the money-shaped decisions: what a coupon is worth, when it stops being
 * redeemable, and — the invariant the whole design rests on — that a discount only ever
 * applies to the PLAN price. The database re-checks all of it in redeem_influencer_coupon();
 * this is the same logic on the quote side, tested without a database.
 */

const months = (over: Partial<CouponTerms> = {}): CouponTerms => ({
  reward_type: "months_free",
  reward_months: 2,
  discount_percent: 0,
  is_active: true,
  starts_at: null,
  ends_at: null,
  max_redemptions: 100,
  current_redemptions: 0,
  ...over,
});

const percent = (over: Partial<CouponTerms> = {}): CouponTerms =>
  months({ reward_type: "percent_off_yearly", reward_months: 0, discount_percent: 20, ...over });

const fixed = (over: Partial<CouponTerms> = {}): CouponTerms =>
  months({ reward_type: "fixed_price", reward_months: 0, fixed_price_inr: 111, ...over });

describe("coupon code format", () => {
  it("normalizes to trimmed uppercase", () => {
    expect(normalizeCode("  ryz-ak7m2q  ")).toBe("RYZ-AK7M2Q");
    expect(normalizeCode(null)).toBe("");
  });

  it("accepts generated codes and rejects junk", () => {
    expect(isValidCouponCodeFormat(generateCouponCode())).toBe(true);
    expect(isValidCouponCodeFormat(generateCouponCode("anjali"))).toBe(true);
    expect(isValidCouponCodeFormat("AB")).toBe(false);
    expect(isValidCouponCodeFormat("has space")).toBe(false);
    expect(isValidCouponCodeFormat("")).toBe(false);
  });

  it("brands the prefix, stripping anything the format check would reject", () => {
    const code = generateCouponCode("anjali!! photo");
    expect(code.startsWith("ANJALIPHOTO-")).toBe(true);
    expect(isValidCouponCodeFormat(code)).toBe(true);
  });

  it("falls back to RYZ when the prefix is entirely stripped", () => {
    expect(generateCouponCode("!!!").startsWith("RYZ-")).toBe(true);
  });

  it("uses an unambiguous alphabet — no I, O, 0, 1 or L in the body", () => {
    for (let i = 0; i < 50; i++) {
      const body = generateCouponCode().split("-")[1];
      expect(body).not.toMatch(/[IO01L]/);
    }
  });
});

describe("eligibility", () => {
  it("accepts a live coupon with capacity", () => {
    expect(checkCouponEligibility(months(), "yearly")).toEqual({ ok: true });
  });

  it("refuses an inactive coupon", () => {
    expect(checkCouponEligibility(months({ is_active: false }), "yearly")).toEqual({
      ok: false,
      reason: "inactive",
    });
  });

  it("honours the campaign window", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    expect(
      checkCouponEligibility(months({ starts_at: "2026-07-01T00:00:00Z" }), "yearly", now),
    ).toEqual({ ok: false, reason: "not_started" });
    expect(
      checkCouponEligibility(months({ ends_at: "2026-06-01T00:00:00Z" }), "yearly", now),
    ).toEqual({ ok: false, reason: "expired" });
    expect(
      checkCouponEligibility(
        months({ starts_at: "2026-06-01T00:00:00Z", ends_at: "2026-07-01T00:00:00Z" }),
        "yearly",
        now,
      ),
    ).toEqual({ ok: true });
  });

  it("fails closed on an unreadable window rather than discounting", () => {
    expect(checkCouponEligibility(months({ starts_at: "not-a-date" }), "yearly")).toEqual({
      ok: false,
      reason: "not_started",
    });
    expect(checkCouponEligibility(months({ ends_at: "not-a-date" }), "yearly")).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("refuses a percent coupon on monthly billing, but allows a months coupon", () => {
    expect(checkCouponEligibility(percent(), "monthly")).toEqual({
      ok: false,
      reason: "yearly_only",
    });
    expect(checkCouponEligibility(months(), "monthly")).toEqual({ ok: true });
  });

  it("refuses once the redemption cap is reached", () => {
    expect(
      checkCouponEligibility(months({ max_redemptions: 100, current_redemptions: 100 }), "yearly"),
    ).toEqual({ ok: false, reason: "cap_reached" });
    expect(
      checkCouponEligibility(months({ max_redemptions: 100, current_redemptions: 99 }), "yearly"),
    ).toEqual({ ok: true });
  });

  it("treats a null cap as uncapped", () => {
    expect(
      checkCouponEligibility(
        months({ max_redemptions: null, current_redemptions: 10_000 }),
        "yearly",
      ),
    ).toEqual({ ok: true });
  });
});

describe("discount", () => {
  it("takes the percentage off the plan price", () => {
    expect(applyCouponDiscount(10000, 20)).toEqual({ price: 8000, discount: 2000 });
  });

  it("is a no-op for a zero percentage or a non-positive price", () => {
    expect(applyCouponDiscount(10000, 0)).toEqual({ price: 10000, discount: 0 });
    expect(applyCouponDiscount(0, 20)).toEqual({ price: 0, discount: 0 });
  });

  it("never returns a negative price, and clamps a percentage over 100", () => {
    expect(applyCouponDiscount(10000, 150)).toEqual({ price: 0, discount: 10000 });
  });

  it("rounds to whole rupees", () => {
    const { price, discount } = applyCouponDiscount(13482, 20);
    expect(Number.isInteger(price)).toBe(true);
    expect(price + discount).toBe(13482);
  });
});

describe("fixed price", () => {
  it("sets the plan price to the fixed amount and reports the rupees saved", () => {
    expect(applyFixedPrice(10541, 111)).toEqual({ price: 111, discount: 10430 });
  });

  it("never surcharges: a fixed price at or above the plan applies no discount", () => {
    expect(applyFixedPrice(10000, 10000)).toEqual({ price: 10000, discount: 0 });
    expect(applyFixedPrice(10000, 99999)).toEqual({ price: 10000, discount: 0 });
  });

  it("is a no-op for a non-positive plan price", () => {
    expect(applyFixedPrice(0, 111)).toEqual({ price: 0, discount: 0 });
  });

  it("rounds a fractional target and treats a bad value as 0", () => {
    expect(applyFixedPrice(10000, 110.6)).toEqual({ price: 111, discount: 9889 });
    expect(applyFixedPrice(10000, Number.NaN)).toEqual({ price: 0, discount: 10000 });
  });

  it("is yearly-only, like the percent coupon", () => {
    expect(checkCouponEligibility(fixed(), "yearly")).toEqual({ ok: true });
    expect(checkCouponEligibility(fixed(), "monthly")).toEqual({
      ok: false,
      reason: "yearly_only",
    });
  });

  it("describes the offer as a final price", () => {
    expect(describeCouponReward(fixed({ fixed_price_inr: 111 }))).toBe(
      "Final price ₹111 (yearly plan)",
    );
  });
});

describe("months reward", () => {
  it("grants months only for a months_free coupon", () => {
    expect(couponMonths(months())).toBe(2);
    expect(couponMonths(percent())).toBe(0);
  });

  it("clamps a bad row to the 1..12 band the DB constraint enforces", () => {
    expect(couponMonths(months({ reward_months: 999 }))).toBe(12);
    expect(couponMonths(months({ reward_months: 0 }))).toBe(0);
    expect(couponMonths(months({ reward_months: -3 }))).toBe(0);
    expect(couponMonths(months({ reward_months: Number.NaN }))).toBe(0);
  });
});

describe("reporting helpers", () => {
  it("counts remaining redemptions, null for uncapped", () => {
    expect(redemptionsRemaining(100, 40)).toBe(60);
    expect(redemptionsRemaining(100, 100)).toBe(0);
    expect(redemptionsRemaining(100, 140)).toBe(0);
    expect(redemptionsRemaining(null, 40)).toBeNull();
  });

  it("describes each reward in one line", () => {
    expect(describeCouponReward(months())).toBe("2 months free");
    expect(describeCouponReward(percent())).toBe("20% off yearly plan");
  });

  it("accepts the billing spellings the referral rules accept", () => {
    for (const b of ["yearly", "annual", "annually", "YEARLY"]) {
      expect(isYearlyBilling(b)).toBe(true);
    }
    for (const b of ["monthly", "", null, undefined]) {
      expect(isYearlyBilling(b)).toBe(false);
    }
  });
});
