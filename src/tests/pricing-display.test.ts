import { describe, it, expect } from "vitest";
import { mergeBusinessPlans } from "@/lib/pricing-display";
import { BUSINESS_PLANS } from "@/lib/pricing.config";
import { resolvePromotion } from "@/lib/promotion";

/**
 * These cards have now drifted twice — the seeded database rows quoted ₹599 while the
 * config billed ₹1,098, and the in-app copy in Settings hardcoded ₹374 struck from ₹599
 * with "3 Team Seats" long after the config said one seat and 500 GB. Both surfaces read
 * mergeBusinessPlans now, so what is asserted here is what a customer is shown in both.
 */

// A row shaped like public.plans after 20260812000000_align_pricing_to_config.sql.
const alignedRows = [
  {
    code: "CREATOR",
    name: "Creator",
    headline: null,
    price_monthly: 1098,
    offer_price_monthly: null,
    storage_included_gb: 500,
    max_team_members: 1,
    features: [],
  },
  {
    code: "STUDIO",
    name: "Studio",
    headline: null,
    price_monthly: 1798,
    offer_price_monthly: null,
    storage_included_gb: 500,
    max_team_members: 10,
    features: [],
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    headline: null,
    price_monthly: -1,
    offer_price_monthly: null,
    storage_included_gb: 99999,
    max_team_members: 99999,
    features: [],
  },
];

describe("mergeBusinessPlans", () => {
  it("falls back to the config when the payload has not landed", () => {
    expect(mergeBusinessPlans(undefined, true)).toEqual(BUSINESS_PLANS);
    expect(mergeBusinessPlans([], true)).toEqual(BUSINESS_PLANS);
  });

  it("renders the aligned rows as the cards customers see", () => {
    const [creator, studio] = mergeBusinessPlans(alignedRows, true);

    expect(creator.priceMonthly).toBe(1098);
    expect(creator.storageDesc).toBe("500 GB Included");
    expect(creator.limits.team).toBe("1 Team Member (Admin)");

    expect(studio.priceMonthly).toBe(1798);
    expect(studio.storageDesc).toBe("500 GB Included");
    expect(studio.limits.team).toBe("10 Team Members");
  });

  it("spells out the sentinel and singular cases rather than deriving them", () => {
    const enterprise = mergeBusinessPlans(alignedRows, true).find((p) => p.id === "enterprise")!;
    // Naive derivation produced "99999 GB Included" and "99999 Team Members".
    expect(enterprise.storageDesc).toBe("Unlimited Storage (Custom)");
    expect(enterprise.limits.team).toBe("Unlimited Team Seats");
  });

  it("keeps marketing copy in the config when the row leaves those columns empty", () => {
    const creator = mergeBusinessPlans(alignedRows, true)[0];
    const configCreator = BUSINESS_PLANS[0];
    expect(creator.description).toBe(configCreator.description);
    expect(creator.features).toEqual(configCreator.features);
  });

  it("shows the offer price only while the offer is live", () => {
    const withOffer = [{ ...alignedRows[0], offer_price_monthly: 899 }];
    expect(mergeBusinessPlans(withOffer, true)[0].priceMonthly).toBe(899);
    expect(mergeBusinessPlans(withOffer, false)[0].priceMonthly).toBe(1098);
  });
});

describe("the Settings compare-plans card", () => {
  // What the card computes for each plan: a monthly headline price struck through with the
  // list price, and the annual total that beginUpgrade actually charges (billing: "yearly").
  const card = (planId: string) => {
    const monthly = resolvePromotion(planId, "monthly");
    const yearly = resolvePromotion(planId, "yearly");
    return {
      price: monthly.finalPrice,
      struck: monthly.originalPrice,
      perYear: yearly.finalPrice,
      save: yearly.annualDiscountApplied,
    };
  };

  it("quotes the founder price against the list price", () => {
    expect(card("creator")).toEqual({ price: 998, struck: 1098, perYear: 8982, save: 25 });
    expect(card("studio")).toEqual({ price: 1498, struck: 1798, perYear: 13482, save: 25 });
  });

  it("treats Enterprise as a quote, not a number", () => {
    // -1 is the "contact us" sentinel; the card must render "Custom", never "₹-1".
    expect(card("enterprise").price).toBe(-1);
  });
});
