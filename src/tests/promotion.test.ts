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
    // Creator: ₹499 (Original ₹599)
    const creatorPricing = resolvePromotion("creator", "monthly");
    expect(creatorPricing.finalPrice).toBe(499);
    expect(creatorPricing.originalPrice).toBe(599);
    expect(creatorPricing.founderStatus).toBe(true);

    // Studio: ₹999 (Original ₹1299)
    const studioPricing = resolvePromotion("studio", "monthly");
    expect(studioPricing.finalPrice).toBe(999);
    expect(studioPricing.originalPrice).toBe(1299);
    expect(studioPricing.founderStatus).toBe(true);

    // Growth: ₹1999 (Original ₹2499)
    const growthPricing = resolvePromotion("growth", "monthly");
    expect(growthPricing.finalPrice).toBe(1999);
    expect(growthPricing.originalPrice).toBe(2499);
    expect(growthPricing.founderStatus).toBe(true);
  });

  it("should calculate correct Founding Member launch prices with 25% annual discount", () => {
    // Creator: monthly is ₹499. Yearly: (499 * 12) * 0.75 = 4491
    const creatorPricing = resolvePromotion("creator", "yearly");
    expect(creatorPricing.finalPrice).toBe(4491);
    expect(creatorPricing.originalPrice).toBe(599 * 12);
    expect(creatorPricing.annualDiscountApplied).toBe(25);

    // Studio: monthly is ₹999. Yearly: (999 * 12) * 0.75 = 8991
    const studioPricing = resolvePromotion("studio", "yearly");
    expect(studioPricing.finalPrice).toBe(8991);
    expect(studioPricing.originalPrice).toBe(1299 * 12);
    expect(studioPricing.annualDiscountApplied).toBe(25);

    // Growth: monthly is ₹1999. Yearly: (1999 * 12) * 0.75 = 17991
    const growthPricing = resolvePromotion("growth", "yearly");
    expect(growthPricing.finalPrice).toBe(17991);
    expect(growthPricing.originalPrice).toBe(2499 * 12);
    expect(growthPricing.annualDiscountApplied).toBe(25);
  });

  it("should throw an error for non-existent plans", () => {
    expect(() => resolvePromotion("invalid-plan", "monthly")).toThrow();
  });
});
