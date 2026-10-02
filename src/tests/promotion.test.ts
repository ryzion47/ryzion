import { describe, it, expect } from "vitest";
import { resolvePromotion } from "../lib/promotion";

describe("Ryzion Centralized Promotion Engine (V3)", () => {
  it("should calculate correct Founding Member launch prices for one-time plans", () => {
    // Starter: ₹399 (Original ₹499)
    const starterPricing = resolvePromotion("starter", "one-time");
    expect(starterPricing.finalPrice).toBe(399);
    expect(starterPricing.originalPrice).toBe(499);
    expect(starterPricing.founderStatus).toBe(true);

    // Premium: ₹699 (Original ₹899)
    const premiumPricing = resolvePromotion("premium", "one-time");
    expect(premiumPricing.finalPrice).toBe(699);
    expect(premiumPricing.originalPrice).toBe(899);
    expect(premiumPricing.founderStatus).toBe(true);
  });

  it("should calculate correct Founding Member launch prices for monthly SaaS plans", () => {
    // Creator: ₹998 (Original ₹1098)
    const creatorPricing = resolvePromotion("creator", "monthly");
    expect(creatorPricing.finalPrice).toBe(998);
    expect(creatorPricing.originalPrice).toBe(1098);
    expect(creatorPricing.founderStatus).toBe(true);

    // Studio: ₹1498 (Original ₹1798)
    const studioPricing = resolvePromotion("studio", "monthly");
    expect(studioPricing.finalPrice).toBe(1498);
    expect(studioPricing.originalPrice).toBe(1798);
    expect(studioPricing.founderStatus).toBe(true);

    // Growth: ₹1999 (Original ₹2499)
    const growthPricing = resolvePromotion("growth", "monthly");
    expect(growthPricing.finalPrice).toBe(1999);
    expect(growthPricing.originalPrice).toBe(2499);
    expect(growthPricing.founderStatus).toBe(true);
  });

  it("should calculate correct Founding Member launch prices with 25% annual discount", () => {
    // Creator: monthly is ₹998. Yearly: (998 * 12) * 0.75 = 8982
    const creatorPricing = resolvePromotion("creator", "yearly");
    expect(creatorPricing.finalPrice).toBe(8982);
    expect(creatorPricing.originalPrice).toBe(1098 * 12);
    expect(creatorPricing.annualDiscountApplied).toBe(25);

    // Studio: monthly is ₹1498. Yearly: (1498 * 12) * 0.75 = 13482
    const studioPricing = resolvePromotion("studio", "yearly");
    expect(studioPricing.finalPrice).toBe(13482);
    expect(studioPricing.originalPrice).toBe(1798 * 12);
    expect(studioPricing.annualDiscountApplied).toBe(25);

    // Growth: monthly is ₹1999. Yearly: (1999 * 12) * 0.75 = 17991
    const growthPricing = resolvePromotion("growth", "yearly");
    expect(growthPricing.finalPrice).toBe(17991);
    expect(growthPricing.originalPrice).toBe(2499 * 12);
    expect(growthPricing.annualDiscountApplied).toBe(25);
  });

  it("always gives yearly at least a standalone 20% discount, even with the offer off", () => {
    // Offer disabled → no founder promo. Yearly must still be 20% cheaper than
    // 12x monthly, so the Monthly/Yearly toggle always changes the price.
    const creatorYearly = resolvePromotion("creator", "yearly", {}, false);
    const creatorMonthly = resolvePromotion("creator", "monthly", {}, false);
    expect(creatorYearly.annualDiscountApplied).toBe(20);
    expect(creatorYearly.finalPrice).toBe(Math.round(1098 * 12 * 0.8)); // 10541
    expect(creatorYearly.finalPrice / 12).toBeLessThan(creatorMonthly.finalPrice);
  });

  it("never stacks the yearly 20% below a bigger promo discount (founder 25% wins)", () => {
    // With the founder offer on, the 25% annual discount is used, not 20 — the
    // floor only raises a smaller/zero annual discount, it never lowers 25.
    const creatorYearly = resolvePromotion("creator", "yearly");
    expect(creatorYearly.annualDiscountApplied).toBe(25);
  });

  it("should throw an error for non-existent plans", () => {
    expect(() => resolvePromotion("invalid-plan", "monthly")).toThrow();
  });
});
