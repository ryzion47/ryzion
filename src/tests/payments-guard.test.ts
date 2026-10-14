import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { assertOrderMatchesPurchase, type RazorpayOrder } from "../lib/payments-guard.server";
import { resolvePromotion } from "../lib/promotion";

// Every rejection logs the real reason server-side; keep the suite output clean.
let errSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errSpy.mockRestore());

const USER = "9a2f218c-58dd-4e82-abbb-7f7da1b68d1a";
const OTHER_USER = "00000000-0000-4000-8000-000000000000";
const ORDER_ID = "order_TN51K0PQKCCVkc";

const creatorYearly = resolvePromotion("creator", "yearly").finalPrice; // 4491
const creatorMonthly = resolvePromotion("creator", "monthly").finalPrice; // 499
const studioYearly = resolvePromotion("studio", "yearly").finalPrice; // 13482

/** A genuine, fully-paid CREATOR/yearly order as Razorpay would return it. */
function paidOrder(over: Partial<RazorpayOrder> = {}): RazorpayOrder {
  return {
    id: ORDER_ID,
    amount: creatorYearly * 100,
    currency: "INR",
    status: "paid",
    notes: { plan: "creator", billing: "yearly", user_id: USER },
    ...over,
  };
}

const expected = (over: Partial<Parameters<typeof assertOrderMatchesPurchase>[1]> = {}) => ({
  orderId: ORDER_ID,
  plan: "creator",
  billing: "yearly",
  userId: USER,
  amountPaise: creatorYearly * 100,
  ...over,
});

describe("assertOrderMatchesPurchase", () => {
  it("accepts an order that matches the claimed purchase", () => {
    expect(() => assertOrderMatchesPurchase(paidOrder(), expected())).not.toThrow();
  });

  it("is case-insensitive about plan and billing", () => {
    const order = paidOrder({ notes: { plan: "Creator", billing: "Yearly", user_id: USER } });
    expect(() =>
      assertOrderMatchesPurchase(order, expected({ plan: "CREATOR", billing: "YEARLY" })),
    ).not.toThrow();
  });

  // The hole this function exists to close: pay for the cheapest tier, claim the dearest.
  it("rejects an upgrade claimed richer than the order that was paid", () => {
    const boughtCheap = paidOrder({
      amount: creatorMonthly * 100,
      notes: { plan: "creator", billing: "monthly", user_id: USER },
    });
    expect(() =>
      assertOrderMatchesPurchase(
        boughtCheap,
        expected({ plan: "studio", billing: "yearly", amountPaise: studioYearly * 100 }),
      ),
    ).toThrow(/could not be verified/i);
  });

  it("rejects an order whose amount does not match the recomputed price", () => {
    expect(() => assertOrderMatchesPurchase(paidOrder({ amount: 100 }), expected())).toThrow();
  });

  it.each(["created", "attempted", undefined])("rejects an order in status %s", (status) => {
    expect(() => assertOrderMatchesPurchase(paidOrder({ status }), expected())).toThrow();
  });

  it("rejects notes describing a different plan even when the amount lines up", () => {
    // Amount is checked against the claim, so a mismatched note is the only signal left.
    const order = paidOrder({ notes: { plan: "studio", billing: "yearly", user_id: USER } });
    expect(() => assertOrderMatchesPurchase(order, expected())).toThrow();
  });

  it("rejects notes describing a different billing period", () => {
    const order = paidOrder({ notes: { plan: "creator", billing: "monthly", user_id: USER } });
    expect(() => assertOrderMatchesPurchase(order, expected())).toThrow();
  });

  it("rejects an order paid for by a different user", () => {
    const order = paidOrder({ notes: { plan: "creator", billing: "yearly", user_id: OTHER_USER } });
    expect(() => assertOrderMatchesPurchase(order, expected())).toThrow();
  });

  it("rejects an order with no server-authored notes", () => {
    expect(() => assertOrderMatchesPurchase(paidOrder({ notes: null }), expected())).toThrow();
    expect(() => assertOrderMatchesPurchase(paidOrder({ notes: {} }), expected())).toThrow();
  });

  it("rejects a missing order", () => {
    expect(() => assertOrderMatchesPurchase(null, expected())).toThrow();
    expect(() => assertOrderMatchesPurchase(undefined, expected())).toThrow();
    expect(() => assertOrderMatchesPurchase({}, expected())).toThrow();
  });

  it("rejects an order id that is not the one being settled", () => {
    expect(() =>
      assertOrderMatchesPurchase(paidOrder({ id: "order_other" }), expected()),
    ).toThrow();
  });

  it("rejects a non-INR order", () => {
    const order = paidOrder({ currency: "USD" });
    expect(() => assertOrderMatchesPurchase(order, expected())).toThrow();
  });

  it("does not leak which check failed to the caller", () => {
    let message = "";
    try {
      assertOrderMatchesPurchase(
        paidOrder({ notes: { plan: "studio", billing: "yearly", user_id: USER } }),
        expected(),
      );
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe("Payment could not be verified against the order on record.");
    // ...but the server log gets the detail.
    expect(errSpy).toHaveBeenCalled();
  });
});
