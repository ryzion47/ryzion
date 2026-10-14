import { describe, it, expect } from "vitest";
import {
  resolveSelfServeStorage,
  STORAGE_TIERS,
  storageChargePrice,
  storageMonthlyShown,
} from "../lib/pricing.config";

/**
 * Regression for the "free 5 TB" bug: the 5 TB tier is priced -1 (quote-only /
 * Contact Sales). Signup and Google-onboarding both add the selected tier's GB
 * to the org and charge its price. Because a quote-only tier has no price, it
 * computed to ₹0 yet its GB were still granted — handing out 5 TB for free.
 * resolveSelfServeStorage is the single source both paths now use: a quote-only
 * tier must grant NO GB and cost nothing, so it can never be self-served.
 */
describe("resolveSelfServeStorage", () => {
  it("prices a paid monthly tier and grants its GB", () => {
    expect(resolveSelfServeStorage("250gb", "monthly")).toEqual({ addedGb: 250, price: 349 });
  });

  it("applies the 25% yearly discount to a paid tier", () => {
    // round(649 * 0.75) * 12 = 487 * 12 = 5844. Charged as shown-per-month × 12, so the /mo
    // label and the yearly total agree.
    expect(resolveSelfServeStorage("500gb", "yearly")).toEqual({ addedGb: 500, price: 5844 });
  });

  it("is case-insensitive about the tier id", () => {
    expect(resolveSelfServeStorage("1TB", "monthly")).toEqual({ addedGb: 1000, price: 1199 });
  });

  it("grants nothing and charges nothing for the quote-only 5 TB tier", () => {
    // The whole point: no free GB, no ₹0 provisioning — it must go through sales.
    expect(resolveSelfServeStorage("5tb", "monthly")).toEqual({ addedGb: 0, price: 0 });
    expect(resolveSelfServeStorage("5tb", "yearly")).toEqual({ addedGb: 0, price: 0 });
  });

  it("is a no-op for an empty, null, or unknown tier id", () => {
    expect(resolveSelfServeStorage("", "monthly")).toEqual({ addedGb: 0, price: 0 });
    expect(resolveSelfServeStorage(null, "yearly")).toEqual({ addedGb: 0, price: 0 });
    expect(resolveSelfServeStorage("9tb", "monthly")).toEqual({ addedGb: 0, price: 0 });
  });

  it("never grants GB for any tier whose price is not positive", () => {
    // Guards against a future quote-only tier being added without this helper
    // being revisited: anything priced <= 0 must grant nothing.
    for (const tier of STORAGE_TIERS) {
      const { addedGb, price } = resolveSelfServeStorage(tier.id, "monthly");
      if (tier.priceMonthly <= 0) {
        expect(addedGb).toBe(0);
        expect(price).toBe(0);
      } else {
        expect(addedGb).toBe(tier.sizeGb);
        expect(price).toBeGreaterThan(0);
      }
    }
  });
});

describe("storage yearly pricing (25% annual discount)", () => {
  it("storageChargePrice: yearly is the discounted per-month rate × 12, monthly is list", () => {
    // 1 TB: round(1199 * 0.75) * 12 = 899 * 12 = 10788/yr
    expect(storageChargePrice(1199, "yearly")).toBe(10788);
    expect(storageChargePrice(1199, "monthly")).toBe(1199);
  });

  it("storageMonthlyShown: yearly shows the discounted per-month rate (₹899/mo for 1 TB)", () => {
    expect(storageMonthlyShown(1199, "yearly")).toBe(899);
    expect(storageMonthlyShown(1199, "monthly")).toBe(1199);
  });

  it("the signup label and the yearly charge are consistent (shown × 12 === charged)", () => {
    for (const tier of STORAGE_TIERS.filter((t) => t.priceMonthly > 0)) {
      expect(storageMonthlyShown(tier.priceMonthly, "yearly") * 12).toBe(
        storageChargePrice(tier.priceMonthly, "yearly"),
      );
    }
  });
});
