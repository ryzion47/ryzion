import { describe, it, expect } from "vitest";
import { resolvePromotion, type Promotion } from "../lib/promotion";

/**
 * Discount codes at signup (referral phase 1).
 *
 * The signup order paths (createStudioSignupOrder / completeStudioSignup) now thread the
 * customer's code into resolvePromotion's context. These lock the engine's behaviour the
 * signup relies on: the discount is the SERVER's decision, keyed by a code — a matching
 * active code discounts, a wrong or expired code silently does not, and the client can
 * never conjure a discount by claiming a code the promotion table doesn't honour.
 */

// A minimal, valid coupon-type promotion: 20% off Creator/Studio when the code matches.
const coupon = (over: Partial<Promotion> = {}): Promotion => ({
  id: "cp1",
  campaign_name: "Welcome 20",
  slug: "WELCOME20",
  type: "coupon",
  status: "active",
  applies_to: ["creator", "studio"],
  pricing_scope: ["monthly", "yearly"],
  discount_type: "percentage",
  discount_value: 20,
  allow_price_lock: false,
  show_banner: false,
  show_countdown: false,
  show_badge: false,
  priority: 50,
  ...over,
});

// resolvePromotion(planId, billing, context, offerActive, promotions)
const price = (couponCode: string | undefined, promos: Promotion[]) =>
  resolvePromotion("creator", "monthly", couponCode ? { couponCode } : {}, true, promos);

describe("signup discount codes", () => {
  it("applies a matching, active coupon", () => {
    const p = price("WELCOME20", [coupon()]);
    // Creator base ₹1098, 20% off → ₹878.
    expect(p.finalPrice).toBe(878);
    expect(p.promotionApplied?.type).toBe("coupon");
  });

  it("is case-sensitive to the exact code (no accidental match)", () => {
    // resolvePromotion matches couponCode === slug exactly; a different code applies nothing.
    expect(price("welcome20", [coupon()]).finalPrice).toBe(1098);
    expect(price("WRONGCODE", [coupon()]).finalPrice).toBe(1098);
  });

  it("does not discount when no code is supplied", () => {
    const p = price(undefined, [coupon()]);
    expect(p.finalPrice).toBe(1098);
    expect(p.promotionApplied).toBeNull();
  });

  it("ignores a coupon that is outside its active window", () => {
    const expired = coupon({ end_date: "2020-01-01T00:00:00Z" });
    expect(price("WELCOME20", [expired]).finalPrice).toBe(1098);
    const future = coupon({ start_date: "2999-01-01T00:00:00Z" });
    expect(price("WELCOME20", [future]).finalPrice).toBe(1098);
  });

  it("only discounts the plans the coupon applies to", () => {
    const growthOnly = coupon({ applies_to: ["growth"] });
    // Code matches but Creator is not in applies_to → no discount.
    expect(price("WELCOME20", [growthOnly]).finalPrice).toBe(1098);
  });

  it("supports a flat-amount coupon too", () => {
    const flat = coupon({ discount_type: "flat", discount_value: 100 });
    expect(price("WELCOME20", [flat]).finalPrice).toBe(998); // 1098 − 100
  });

  it("a coupon never applies without its code even when it is the only promo", () => {
    // The whole point of a coupon vs a founder offer: it is gated on the code, so an empty
    // context must not hand out the discount.
    expect(price(undefined, [coupon()]).promotionApplied).toBeNull();
  });
});
