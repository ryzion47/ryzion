import { describe, expect, it } from "vitest";
import { buildLedger, receivedBaseBetween, summarizeLedger } from "@/lib/finance-ledger";

const project = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  name: "Priya × Rahul",
  type: "Wedding",
  budget_inr: 500000,
  event_date: "2027-02-14",
  created_at: "2026-12-01T00:00:00Z",
  notes: JSON.stringify({
    payments: {
      tax_pct: 18,
      gst_type: "exclusive",
      splits: [
        { label: "Advance", amount: 118000, status: "Received", received_at: "2026-12-10" },
        { label: "Final", amount: 472000, status: "Received", received_at: "2027-02-14" },
      ],
    },
  }),
  ...over,
});

const ledger = () => buildLedger({ invoices: [], payments: [], projects: [project() as any] });
const ms = (d: string) => new Date(d).getTime();

describe("receivedBaseBetween", () => {
  it("counts only payments received in the period, net of GST", () => {
    // ₹1,18,000 incl. 18% GST is ₹1,00,000 before tax.
    expect(receivedBaseBetween(ledger(), ms("2026-12-01"), ms("2027-01-01"))).toBe(100000);
    expect(receivedBaseBetween(ledger(), ms("2027-02-01"), ms("2027-03-01"))).toBe(400000);
  });

  it("over all time it matches the dashboard's figure", () => {
    const l = ledger();
    expect(receivedBaseBetween(l, 0, ms("2100-01-01"))).toBe(
      summarizeLedger(l).revenueReceivedBase,
    );
  });

  it("is zero when nothing was received in the period", () => {
    expect(receivedBaseBetween(ledger(), ms("2026-01-01"), ms("2026-06-01"))).toBe(0);
  });
});
