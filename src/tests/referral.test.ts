import { describe, it, expect } from "vitest";
import {
  generateReferralCode,
  isValidReferralCodeFormat,
  applyRefereeDiscount,
  REFEREE_DISCOUNT_PCT,
  REFEREE_DISCOUNT_STACKS,
} from "@/lib/referral-code";
import { isSelfReferral } from "@/lib/referral.functions";

/**
 * Referral phase 2a — the pure logic the signup path leans on. The DB glue (issuance,
 * resolution, attribution) is thin and RLS-guarded; the decisions worth locking are here:
 * codes are well-formed and unambiguous, the referee discount is server-computed and stable,
 * and self-referral is refused.
 */

describe("generateReferralCode", () => {
  it("produces an unambiguous PREFIX-BODY code", () => {
    for (let i = 0; i < 200; i++) {
      const c = generateReferralCode();
      expect(c).toMatch(/^RYZ-[A-HJ-NP-Z2-9]{6}$/); // no I/O/0/1/L
      expect(isValidReferralCodeFormat(c)).toBe(true);
    }
  });

  it("does not collide across a large sample", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(generateReferralCode());
    expect(seen.size).toBeGreaterThan(995);
  });
});

describe("isValidReferralCodeFormat", () => {
  it("accepts our shape and is case-insensitive", () => {
    expect(isValidReferralCodeFormat("RYZ-7K3MQ9")).toBe(true);
    expect(isValidReferralCodeFormat("ryz-7k3mq9")).toBe(true);
    expect(isValidReferralCodeFormat("  RYZ-7K3MQ9  ")).toBe(true);
  });
  it("rejects junk before it ever hits the DB", () => {
    for (const c of [undefined, null, "", "hello", "1234", "RYZ", "RYZ-", "-ABCDEF", "R-Z"]) {
      expect(isValidReferralCodeFormat(c as any)).toBe(false);
    }
  });
});

describe("applyRefereeDiscount", () => {
  it("takes the configured percentage off the payable price (stacking default)", () => {
    expect(REFEREE_DISCOUNT_PCT).toBe(20);
    expect(REFEREE_DISCOUNT_STACKS).toBe(true);
    // Creator founder price ₹998 → 20% off → ₹798.
    expect(applyRefereeDiscount(998, 1098)).toEqual({ price: 798, discount: 200 });
    // Studio founder ₹1498 → ₹1198.
    expect(applyRefereeDiscount(1498, 1798)).toEqual({ price: 1198, discount: 300 });
  });

  it("reports the discount as payable − price, always non-negative", () => {
    const r = applyRefereeDiscount(1000, 1200);
    expect(r.discount).toBe(1000 - r.price);
    expect(r.discount).toBeGreaterThanOrEqual(0);
  });

  it("is a no-op on a custom/zero price", () => {
    expect(applyRefereeDiscount(0, 0)).toEqual({ price: 0, discount: 0 });
    expect(applyRefereeDiscount(-1, -1)).toEqual({ price: -1, discount: 0 });
  });

  it("never returns a negative price", () => {
    expect(applyRefereeDiscount(1, 1).price).toBeGreaterThanOrEqual(0);
  });
});

describe("isSelfReferral", () => {
  it("catches a user redeeming their own code", () => {
    expect(isSelfReferral("u1", "u1")).toBe(true);
    expect(isSelfReferral("u1", "u2")).toBe(false);
  });
});
