import { describe, it, expect } from "vitest";
import {
  generateReferralCode,
  isValidReferralCodeFormat,
  isQualifyingPurchase,
  monthsForTier,
  applyRefereeDiscount,
  isSelfReferral,
  isRewardDue,
  rewardsRemaining,
  addMonths,
  computeExtension,
  REFEREE_DISCOUNT_PCT,
  REWARD_HOLD_DAYS,
  REWARD_CAP,
  MONTHS_BY_TIER,
} from "@/lib/referral";

/**
 * Referral (free-months, two-sided) — the pure rules that decide who gets what. The DB glue
 * (issuance, attribution, conversion, reward, void) is verified live against dev.
 */

describe("codes", () => {
  it("generates an unambiguous, format-valid code that doesn't collide", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const c = generateReferralCode();
      expect(c).toMatch(/^RYZ-[A-HJ-NP-Z2-9]{6}$/);
      expect(isValidReferralCodeFormat(c)).toBe(true);
      seen.add(c);
    }
    expect(seen.size).toBeGreaterThan(995);
  });
  it("accepts legacy codes and rejects junk", () => {
    expect(isValidReferralCodeFormat("RYZ-RC-B4C7366")).toBe(true); // legacy shape
    expect(isValidReferralCodeFormat("ryz-ref1-3255510")).toBe(true);
    for (const j of [undefined, null, "", "ab", "!!"]) {
      expect(isValidReferralCodeFormat(j as any)).toBe(false);
    }
  });
});

describe("qualification & months", () => {
  it("only an annual purchase qualifies", () => {
    for (const b of ["yearly", "annual", "annually", "YEARLY"])
      expect(isQualifyingPurchase(b)).toBe(true);
    for (const b of ["monthly", "", null, undefined, "one-time"])
      expect(isQualifyingPurchase(b as any)).toBe(false);
  });
  it("months scale by the referee's tier", () => {
    expect(MONTHS_BY_TIER).toEqual({ creator: 2, studio: 4, growth: 6 });
    expect(monthsForTier("creator")).toBe(2);
    expect(monthsForTier("STUDIO")).toBe(4);
    expect(monthsForTier("growth")).toBe(6);
    expect(monthsForTier("enterprise")).toBe(0);
    expect(monthsForTier(null)).toBe(0);
  });
});

describe("referee discount", () => {
  it("takes 20% off the payable price", () => {
    expect(REFEREE_DISCOUNT_PCT).toBe(20);
    expect(applyRefereeDiscount(998)).toEqual({ price: 798, discount: 200 }); // Creator founder
    expect(applyRefereeDiscount(1498)).toEqual({ price: 1198, discount: 300 }); // Studio founder
    expect(applyRefereeDiscount(0)).toEqual({ price: 0, discount: 0 });
  });
});

describe("self-referral", () => {
  it("catches a user's own code", () => {
    expect(isSelfReferral("u1", "u1")).toBe(true);
    expect(isSelfReferral("u1", "u2")).toBe(false);
  });
});

describe("hold & cap", () => {
  const now = new Date("2026-08-19T00:00:00Z");
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
  it("pays only after the 7-day hold, fails closed on bad dates", () => {
    expect(REWARD_HOLD_DAYS).toBe(7);
    expect(isRewardDue(daysAgo(7), now)).toBe(true);
    expect(isRewardDue(daysAgo(6), now)).toBe(false);
    expect(isRewardDue(null, now)).toBe(false);
    expect(isRewardDue("nope", now)).toBe(false);
  });
  it("caps at 10", () => {
    expect(REWARD_CAP).toBe(10);
    expect(rewardsRemaining(0)).toBe(10);
    expect(rewardsRemaining(10)).toBe(0);
    expect(rewardsRemaining(99)).toBe(0);
  });
});

describe("subscription extension", () => {
  it("adds months, clamping month-end overflow", () => {
    expect(addMonths("2026-01-31T00:00:00.000Z", 1)).toBe("2026-02-28T00:00:00.000Z");
    expect(addMonths("2026-03-15T00:00:00.000Z", 2)).toBe("2026-05-15T00:00:00.000Z");
  });
  it("extends from the END of the current term when it is in the future", () => {
    const now = new Date("2026-08-19T00:00:00Z");
    const future = "2026-12-19T00:00:00.000Z"; // 4 months of runway left
    const { oldRenewsAt, newRenewsAt } = computeExtension(future, 2, now);
    expect(oldRenewsAt).toBe(future);
    expect(newRenewsAt).toBe("2027-02-19T00:00:00.000Z"); // +2 months onto the end
  });
  it("extends from now when the current term has already lapsed", () => {
    const now = new Date("2026-08-19T00:00:00Z");
    const past = "2026-01-01T00:00:00.000Z";
    const { oldRenewsAt, newRenewsAt } = computeExtension(past, 2, now);
    expect(oldRenewsAt).toBe(now.toISOString());
    expect(newRenewsAt).toBe("2026-10-19T00:00:00.000Z");
  });
});
