import { describe, it, expect } from "vitest";
import {
  DEFAULT_GST_RATE,
  computeGstAmount,
  computeProposalTotals,
  deriveGstRate,
} from "../lib/gst";

describe("proposal GST", () => {
  it("keeps 18% as the default so migrated rows are unchanged", () => {
    expect(DEFAULT_GST_RATE).toBe(18);
    // The exact number the old `subtotal * 0.18` literal produced, for the same input.
    expect(computeGstAmount(100000, true, 18)).toBe(18000);
  });

  it("applies a user-entered rate other than 18", () => {
    expect(computeGstAmount(100000, true, 5)).toBe(5000);
    expect(computeGstAmount(100000, true, 12)).toBe(12000);
    expect(computeGstAmount(45000, true, 12)).toBe(5400);
  });

  it("charges nothing when the toggle is off, whatever the rate says", () => {
    // Turning GST off must not leave a stale amount behind — this is the whole point of the
    // toggle being independent of the rate field.
    expect(computeGstAmount(100000, false, 18)).toBe(0);
    expect(computeProposalTotals(100000, false, 18)).toEqual({
      subtotal: 100000,
      gstAmount: 0,
      totalAmount: 100000,
    });
  });

  it("stores amounts exclusive: subtotal is pre-tax and total is the sum", () => {
    const t = computeProposalTotals(50000, true, 18);
    expect(t.subtotal).toBe(50000); // untouched by tax
    expect(t.gstAmount).toBe(9000);
    expect(t.totalAmount).toBe(59000);
    // The invariant every view depends on.
    expect(t.subtotal + t.gstAmount).toBe(t.totalAmount);
  });

  it("rounds to paise rather than carrying float noise", () => {
    // 33333.33 * 0.18 = 5999.9994 in float
    expect(computeGstAmount(33333.33, true, 18)).toBe(6000);
    expect(computeGstAmount(1234.56, true, 7.5)).toBe(92.59);
  });

  it("treats a 0% rate as zero tax, not as the default", () => {
    expect(computeGstAmount(100000, true, 0)).toBe(0);
    expect(computeProposalTotals(100000, true, 0).totalAmount).toBe(100000);
  });

  it("survives a non-finite rate instead of writing NaN into money columns", () => {
    expect(computeGstAmount(100000, true, Number.NaN)).toBe(0);
    expect(computeProposalTotals(100000, true, Number.NaN).totalAmount).toBe(100000);
  });

  it("survives a non-finite subtotal — all three stored columns stay numbers", () => {
    // These three values are written straight to NUMERIC columns; NaN must never reach them.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const t = computeProposalTotals(bad, true, 18);
      expect(Number.isFinite(t.subtotal)).toBe(true);
      expect(Number.isFinite(t.gstAmount)).toBe(true);
      expect(Number.isFinite(t.totalAmount)).toBe(true);
      expect(t).toEqual({ subtotal: 0, gstAmount: 0, totalAmount: 0 });
    }
  });

  it("derives an invoice's rate from the amounts actually stored", () => {
    expect(deriveGstRate(100000, 18000)).toBe(18);
    expect(deriveGstRate(100000, 5000)).toBe(5);
    // The case the old hardcoded label got wrong: no tax charged, but it still printed "18%".
    expect(deriveGstRate(100000, 0)).toBe(0);
    // And a zero-amount invoice must not divide by zero.
    expect(deriveGstRate(0, 0)).toBe(0);
  });
});
