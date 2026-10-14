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
    expect(resolveSelfServeStorage("250gb", "monthly")).toEqual({ addedGb: 250, price: 399 });
  });

  it("applies the standard 20% yearly discount to a paid tier", () => {
    // round(799 * 0.8) * 12 = 639 * 12 = 7668 (was 25% / 7191 before the storage discount was
    // aligned). Charged as shown-per-month × 12, so the /mo label and the yearly total agree.
    expect(resolveSelfServeStorage("500gb", "yearly")).toEqual({ addedGb: 500, price: 7668 });
  });

  it("is case-insensitive about the tier id", () => {
    expect(resolveSelfServeStorage("1TB", "monthly")).toEqual({ addedGb: 1000, price: 1500 });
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

describe("storage yearly pricing (20% annual discount)", () => {
  it("storageChargePrice: yearly is 12 months less 20%, monthly is the list price", () => {
    // 1 TB: 1500/mo -> 1500*12*0.8 = 14400/yr
    expect(storageChargePrice(1500, "yearly")).toBe(14400);
    expect(storageChargePrice(1500, "monthly")).toBe(1500);
  });

  it("storageMonthlyShown: yearly shows the discounted per-month rate (₹1,200/mo for 1 TB)", () => {
    expect(storageMonthlyShown(1500, "yearly")).toBe(1200);
    expect(storageMonthlyShown(1500, "monthly")).toBe(1500);
  });

  it("the signup label and the yearly charge are consistent (shown × 12 === charged)", () => {
    for (const tier of STORAGE_TIERS.filter((t) => t.priceMonthly > 0)) {
      expect(storageMonthlyShown(tier.priceMonthly, "yearly") * 12).toBe(
        storageChargePrice(tier.priceMonthly, "yearly"),
      );
    }
  });
});
