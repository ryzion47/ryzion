import { describe, it, expect } from "vitest";
import {
  buildLedger,
  summarizeLedger,
  gstInvoiceCsv,
  nextInvoiceNumber,
  nextGstr1Due,
  type InvoiceRow,
  type ProjectRow,
  type PaymentRow,
} from "../lib/finance-ledger";

const NOW = new Date("2026-10-04T12:00:00+05:30").getTime();

const plan = (budget: number, splits: { amount: number; received?: boolean; due: string }[]) =>
  JSON.stringify({
    schedule: [],
    payments: {
      total_amount: budget,
      tax_pct: 18,
      gst_type: "exclusive",
      splits: splits.map((s) => ({
        label: "x",
        amount: s.amount,
        due_date: s.due,
        mode: s.received ? "UPI" : "—",
        status: s.received ? "Received" : "Pending",
      })),
    },
  });

const project = (
  id: string,
  budget: number,
  notes: string,
  event_date = "2026-11-08",
): ProjectRow => ({
  id,
  name: `Project ${id}`,
  type: "studio",
  budget_inr: budget,
  notes,
  event_date,
  created_at: "2026-08-01T00:00:00Z",
  updated_at: "2026-09-01T00:00:00Z",
});

const invoice = (id: string, amount: number, extra: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id,
  number: `INV-2026-${id}`,
  client_name: `Client ${id}`,
  amount,
  tax_amount: Math.round(amount * 0.18),
  status: "sent",
  due_date: "2026-10-20",
  issued_at: "2026-09-20T00:00:00Z",
  paid_at: null,
  notes: null,
  project_id: null,
  ...extra,
});

describe("finance ledger: no double counting", () => {
  // Aarav & Diya: ₹4,85,000 + 18% GST = ₹5,72,300; 30% advance received.
  const aarav = project(
    "aarav",
    485000,
    plan(485000, [
      { amount: 171690, received: true, due: "2026-09-05" },
      { amount: 228920, due: "2026-10-25" },
      { amount: 171690, due: "2026-12-03" },
    ]),
  );

  it("counts a project's payment plan when no invoice is linked", () => {
    const l = buildLedger({ invoices: [], payments: [], projects: [aarav] }, NOW);
    const s = summarizeLedger(l, NOW);
    expect(l.invoices).toHaveLength(1);
    expect(l.invoices[0].source).toBe("project");
    expect(s.outstanding).toBe(572300 - 171690);
    expect(s.gst.output).toBe(87300);
  });

  it("drops the project's plan once an invoice is linked to it (no double count)", () => {
    const inv = invoice("047", 242500, { project_id: "aarav" });
    const pay: PaymentRow = {
      id: "p1",
      invoice_id: "047",
      amount: 286150,
      received_at: "2026-09-05T06:30:00Z",
    };
    const l = buildLedger({ invoices: [inv], payments: [pay], projects: [aarav] }, NOW);
    const s = summarizeLedger(l, NOW);
    expect(l.supersededProjectIds).toEqual(["aarav"]);
    expect(l.invoices.map((i) => i.id)).toEqual(["047"]);
    expect(l.payments.map((p) => p.id)).toEqual(["p1"]); // the plan's received split is not added
    expect(s.gst.output).toBe(43650);
    expect(s.outstanding).toBe(0);
  });

  it("keeps an unlinked invoice AND the project (they're separate money)", () => {
    const inv = invoice("060", 50000);
    const l = buildLedger({ invoices: [inv], payments: [], projects: [aarav] }, NOW);
    expect(l.invoices).toHaveLength(2);
  });

  it("a void invoice doesn't supersede the project or count anywhere", () => {
    const inv = invoice("061", 242500, { project_id: "aarav", status: "void" });
    const l = buildLedger({ invoices: [inv], payments: [], projects: [aarav] }, NOW);
    const s = summarizeLedger(l, NOW);
    expect(l.supersededProjectIds).toEqual([]);
    expect(s.gst.output).toBe(87300); // project only
  });

  it("revenue is received money net of GST", () => {
    const inv = invoice("047", 100000, { project_id: "aarav" });
    const pay: PaymentRow = {
      id: "p",
      invoice_id: "047",
      amount: 59000,
      received_at: "2026-09-30T00:00:00Z",
    };
    const s = summarizeLedger(
      buildLedger({ invoices: [inv], payments: [pay], projects: [aarav] }, NOW),
      NOW,
    );
    expect(s.revenueReceivedBase).toBe(50000); // half of ₹1,18,000 paid → half of ₹1,00,000 base
  });
});

describe("invoice status", () => {
  it("marks an unpaid invoice past its due date as overdue", () => {
    const l = buildLedger(
      { invoices: [invoice("1", 1000, { due_date: "2026-09-30" })], payments: [], projects: [] },
      NOW,
    );
    expect(l.invoices[0].status).toBe("overdue");
  });

  it("an invoice marked paid without payment rows is settled, not owed", () => {
    const l = buildLedger(
      { invoices: [invoice("1", 1000, { status: "paid" })], payments: [], projects: [] },
      NOW,
    );
    expect(l.invoices[0].pending_amount).toBe(0);
    expect(summarizeLedger(l, NOW).outstanding).toBe(0);
  });
});

describe("GST export", () => {
  it("escapes commas and quotes and lists each invoice once", () => {
    const inv = invoice("9", 1000, { client_name: 'Rao, "Anu" & Dev' });
    const csv = gstInvoiceCsv(buildLedger({ invoices: [inv], payments: [], projects: [] }, NOW));
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"Rao, ""Anu"" & Dev"');
    expect(lines[1]).toContain(",18,");
  });

  it("leaves out drafts and void invoices", () => {
    const csv = gstInvoiceCsv(
      buildLedger(
        {
          invoices: [invoice("1", 1, { status: "draft" }), invoice("2", 1, { status: "void" })],
          payments: [],
          projects: [],
        },
        NOW,
      ),
    );
    expect(csv.split("\r\n")).toHaveLength(1);
  });
});

describe("numbering and due dates", () => {
  it("never reuses a number after a delete", () => {
    expect(nextInvoiceNumber(["INV-2026-0001", "INV-2026-0003"], 2026)).toBe("INV-2026-0004");
    expect(nextInvoiceNumber(["INV-2026-055", "INV-2025-0099"], 2026)).toBe("INV-2026-0056");
    expect(nextInvoiceNumber([], 2026)).toBe("INV-2026-0001");
  });

  it("GSTR-1 (monthly) is due on the 11th of the next month", () => {
    const d = nextGstr1Due(new Date("2026-10-04T10:00:00"));
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 11, 11]);
    const dec = nextGstr1Due(new Date("2026-12-20T10:00:00"));
    expect([dec.getFullYear(), dec.getMonth() + 1, dec.getDate()]).toEqual([2027, 1, 11]);
  });
});
