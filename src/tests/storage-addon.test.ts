import { describe, it, expect } from "vitest";
import {
  assertOrderMatchesStorageAddon,
  assertOrderMatchesPurchase,
  type RazorpayOrder,
} from "../lib/payments-guard.server";
import { deriveBillingPeriod } from "../lib/settings.functions";

/**
 * The storage add-on is a second thing money can buy, so it needs the same guard the plan
 * upgrade has: the razorpay_signature proves a payment is real and says nothing about what
 * it bought. What is asserted here is that an order for one pack cannot be redeemed as
 * another, and that the two purchase kinds cannot be swapped for each other.
 */

const paidOrder = (over: Partial<RazorpayOrder> = {}): RazorpayOrder => ({
  id: "order_STG1",
  amount: 19900, // ₹199, the 100 GB pack monthly
  currency: "INR",
  status: "paid",
  notes: { type: "storage_addon", pack: "100gb", billing: "monthly", user_id: "user-1" },
  ...over,
});

const expected = (over: Partial<Parameters<typeof assertOrderMatchesStorageAddon>[1]> = {}) => ({
  orderId: "order_STG1",
  pack: "100gb",
  billing: "monthly",
  userId: "user-1",
  amountPaise: 19900,
  ...over,
});

describe("assertOrderMatchesStorageAddon", () => {
  it("accepts the order it was told to expect", () => {
    expect(() => assertOrderMatchesStorageAddon(paidOrder(), expected())).not.toThrow();
  });

  it("is case-insensitive about pack and billing", () => {
    const order = paidOrder({
      notes: { type: "storage_addon", pack: "100GB", billing: "MONTHLY", user_id: "user-1" },
    });
    expect(() => assertOrderMatchesStorageAddon(order, expected())).not.toThrow();
  });

  it("rejects a cheaper pack redeemed as a dearer one", () => {
    // Ordered and paid for 100 GB at ₹199; claiming the 2 TB pack on the way back.
    expect(() =>
      assertOrderMatchesStorageAddon(paidOrder(), expected({ pack: "2tb", amountPaise: 19900 })),
    ).toThrow();
  });

  it("rejects a monthly order claimed as yearly", () => {
    expect(() =>
      assertOrderMatchesStorageAddon(paidOrder(), expected({ billing: "yearly" })),
    ).toThrow();
  });

  it("rejects an amount that does not match to the paise", () => {
    expect(() => assertOrderMatchesStorageAddon(paidOrder({ amount: 100 }), expected())).toThrow();
  });

  it("rejects an order that has not been paid", () => {
    expect(() =>
      assertOrderMatchesStorageAddon(paidOrder({ status: "attempted" }), expected()),
    ).toThrow();
  });

  it("rejects an order belonging to another user", () => {
    expect(() =>
      assertOrderMatchesStorageAddon(paidOrder(), expected({ userId: "user-2" })),
    ).toThrow();
  });

  it("rejects a plan order redeemed as storage", () => {
    // A plan order carries no `type` note, which is precisely what makes it unusable here.
    const planOrder = paidOrder({
      notes: { plan: "creator", billing: "monthly", user_id: "user-1" },
    });
    expect(() => assertOrderMatchesStorageAddon(planOrder, expected())).toThrow();
  });

  it("rejects a storage order redeemed as a plan", () => {
    expect(() =>
      assertOrderMatchesPurchase(paidOrder(), {
        orderId: "order_STG1",
        plan: "creator",
        billing: "monthly",
        userId: "user-1",
        amountPaise: 19900,
      }),
    ).toThrow();
  });
});

describe("deriveBillingPeriod", () => {
  // The subscriptions table records renews_at as +30 or +365 days but never stores which
  // was bought, so the span is the only evidence available.
  const span = (days: number) => {
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date(start.getTime() + days * 86400000);
    return deriveBillingPeriod(start.toISOString(), end.toISOString());
  };

  it("reads a 30-day span as monthly and a 365-day span as yearly", () => {
    expect(span(30)).toBe("monthly");
    expect(span(365)).toBe("yearly");
  });

  it("does not flip on a few days of drift either side", () => {
    expect(span(28)).toBe("monthly");
    expect(span(35)).toBe("monthly");
    expect(span(360)).toBe("yearly");
    expect(span(370)).toBe("yearly");
  });

  it("returns null rather than guessing when the dates cannot say", () => {
    expect(deriveBillingPeriod(null, null)).toBeNull();
    expect(deriveBillingPeriod("2026-01-01T00:00:00Z", null)).toBeNull();
    expect(deriveBillingPeriod(null, "2026-02-01T00:00:00Z")).toBeNull();
    // An expired subscription whose renewal is already behind its purchase date.
    expect(span(-10)).toBeNull();
  });
});
