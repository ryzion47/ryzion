/**
 * One ledger for every money figure in the app (Finance page, dashboard, GST export).
 *
 * A studio's receivables live in two places:
 *   1. `invoices` (+ `payments`): documents the studio raised.
 *   2. a project's payment plan (`projects.notes.payments`: budget, GST, splits).
 * Both describe the same money when an invoice is raised for a project, so adding them
 * double-counts outstanding, collections and GST. The rule:
 *
 *   - An invoice linked to a project (`invoices.project_id`) is the record for that project:
 *     the project's own plan is NOT counted again.
 *   - A project with no linked invoice counts through its payment plan.
 *   - An invoice with no project always counts.
 *
 * Pure (no I/O) so it can be shared by server functions and the dashboard, and unit-tested.
 */
import type { Invoice, Payment } from "./finance.functions";

/**
 * The short code in a project invoice number ("INV-PRIYAR-01"). Only A-Z and 0-9: a tax invoice
 * number may not carry symbols like the "×" in "Priya × Rahul" (QA 24 Dec, ISSUE-015). Names with
 * no Latin letters fall back to the project id so the number is never empty.
 */
export function invoiceCode(name: string | null | undefined, id: string): string {
  const code = String(name ?? "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 6)
    .toUpperCase();
  return code || id.replace(/-/g, "").slice(0, 6).toUpperCase();
}

const DAY = 86400000;
const toPaise = (n: number) => Math.round(n * 100) / 100;

export type InvoiceRow = {
  id: string;
  number: string;
  client_name: string;
  amount: number | string;
  tax_amount: number | string | null;
  status: string;
  due_date: string | null;
  issued_at: string;
  paid_at: string | null;
  notes: string | null;
  currency?: string | null;
  project_id?: string | null;
};

export type PaymentRow = {
  id: string;
  invoice_id: string | null;
  amount: number | string;
  currency?: string | null;
  method?: string | null;
  reference?: string | null;
  client_name?: string | null;
  received_at: string | null;
  created_at?: string;
};

export type ProjectRow = {
  id: string;
  name: string;
  type?: string | null;
  budget_inr: number | string | null;
  notes: unknown;
  event_date: string | null;
  created_at: string;
  updated_at?: string | null;
};

export function parseSafeDate(d: unknown, fallback: string): string {
  if (!d) return fallback;
  const parsed = new Date(d as string);
  if (!isNaN(parsed.getTime())) return parsed.toISOString();
  const withTime = new Date(`${d}T12:00:00Z`);
  if (!isNaN(withTime.getTime())) return withTime.toISOString();
  return fallback;
}

type PlanSplit = {
  amount?: number | string;
  status?: string;
  mode?: string;
  due_date?: string;
  /** Set when the studio marks the split received; older splits only have due_date. */
  received_at?: string;
};
type ProjectNotes = {
  gst_rate?: number | string;
  gst_type?: string;
  payments?: {
    tax_pct?: number | string;
    gst_type?: string;
    splits?: PlanSplit[];
    /** A real INV-YYYY-NNNN number, stamped when the plan was written (ISSUE-068). */
    invoice_number?: string;
  };
};

function parseNotes(notes: unknown): ProjectNotes | null {
  if (!notes) return null;
  if (typeof notes === "object") return notes as ProjectNotes;
  try {
    return JSON.parse(String(notes)) as ProjectNotes;
  } catch {
    return null; // free-form text notes carry no payment plan
  }
}

/**
 * A project invoice's number. Plans written since 25 Dec carry a real INV-YYYY-NNNN number from
 * the same sequence as Finance invoices, so the list no longer mixes two formats (ISSUE-068).
 * Older plans keep the INV-<CODE>-01 they were already issued under.
 */
export function projectInvoiceNumber(p: { id: string; name?: string | null; notes?: unknown }) {
  const stamped = parseNotes(p.notes)?.payments?.invoice_number;
  return typeof stamped === "string" && stamped ? stamped : `INV-${invoiceCode(p.name, p.id)}-01`;
}

/** Numbers already stamped on projects, so a new invoice never reuses one. */
export function stampedInvoiceNumbers(projects: { notes?: unknown }[]): string[] {
  return projects
    .map((p) => parseNotes(p.notes)?.payments?.invoice_number)
    .filter((n): n is string => typeof n === "string" && !!n);
}

/** A project's contract value and received splits, from its payment plan. */
export function projectContract(p: ProjectRow) {
  const notes = parseNotes(p.notes);
  const budget = Number(p.budget_inr || 0);
  const splits: PlanSplit[] = notes?.payments?.splits || [];
  const taxPct = Number(notes?.payments?.tax_pct ?? notes?.gst_rate ?? 0);
  const gstType =
    notes?.payments?.gst_type || notes?.gst_type || (taxPct > 0 ? "exclusive" : "none");
  const taxAmount =
    gstType === "none" || taxPct <= 0
      ? 0
      : gstType === "inclusive"
        ? toPaise(budget - budget / (1 + taxPct / 100))
        : toPaise(budget * (taxPct / 100));
  const baseAmount = gstType === "inclusive" ? toPaise(budget / (1 + taxPct / 100)) : budget;
  const totalAmount = baseAmount + taxAmount;
  const received = splits.filter((s) => s.status === "Received");
  const paid = received.reduce((sum, s) => sum + Number(s.amount || 0), 0);
  return { baseAmount, taxAmount, totalAmount, taxPct, gstType, received, paid };
}

export type LedgerInvoice = Invoice;

export type Ledger = {
  invoices: LedgerInvoice[];
  payments: Payment[];
  /** Projects whose payment plan is superseded by a linked invoice. */
  supersededProjectIds: string[];
};

export function buildLedger(
  rows: { invoices: InvoiceRow[]; payments: PaymentRow[]; projects: ProjectRow[] },
  now = Date.now(),
): Ledger {
  const invoices: LedgerInvoice[] = [];
  const payments: Payment[] = [];

  for (const p of rows.payments) {
    payments.push({
      id: p.id,
      invoice_id: p.invoice_id,
      amount: Number(p.amount),
      currency: p.currency || "INR",
      method: p.method || "manual",
      reference: p.reference ?? null,
      client_name: p.client_name ?? null,
      received_at: parseSafeDate(p.received_at, p.created_at ?? new Date(now).toISOString()),
    });
  }

  for (const i of rows.invoices) {
    const recorded = payments
      .filter((p) => p.invoice_id === i.id)
      .reduce((sum, p) => sum + Number(p.amount), 0);
    const base = Number(i.amount);
    const tax = Number(i.tax_amount || 0);
    const total = base + tax;
    // An invoice the studio explicitly marked paid is settled even without payment rows.
    const paid = i.status === "paid" ? Math.max(recorded, total) : recorded;
    const pending = Math.max(0, total - paid);
    let status = i.status as Invoice["status"];
    if (status !== "void" && status !== "draft") {
      if (pending === 0 && total > 0) status = "paid";
      else if (i.due_date && new Date(i.due_date).getTime() < now) status = "overdue";
      else status = "sent";
    }
    invoices.push({
      id: i.id,
      number: i.number,
      client_name: i.client_name,
      amount: base,
      tax_amount: tax,
      total_amount: total,
      paid_amount: paid,
      pending_amount: pending,
      currency: i.currency || "INR",
      status,
      due_date: i.due_date,
      issued_at: i.issued_at,
      paid_at: i.paid_at,
      notes: i.notes,
      source: "invoice",
      project_id: i.project_id ?? null,
    });
  }

  // A project is superseded once any live (not void) invoice is linked to it.
  const superseded = new Set(
    rows.invoices.filter((i) => i.project_id && i.status !== "void").map((i) => i.project_id!),
  );

  for (const proj of rows.projects) {
    if (superseded.has(proj.id)) continue;
    const c = projectContract(proj);
    if (c.totalAmount <= 0 && c.paid <= 0) continue; // no contract value, nothing to bill

    c.received.forEach((split, idx) => {
      const amount = Number(split.amount || 0);
      if (amount <= 0) return;
      payments.push({
        id: `pay_proj_${proj.id}_${idx}`,
        invoice_id: proj.id,
        amount,
        currency: "INR",
        method: split.mode || "UPI",
        reference: `PROJ-${invoiceCode(proj.name, proj.id)}-M${idx + 1}`,
        client_name: proj.name,
        received_at: parseSafeDate(split.received_at || split.due_date, proj.created_at),
      });
    });

    const pending = Math.max(0, c.totalAmount - c.paid);
    const isOverdue = !!proj.event_date && new Date(proj.event_date).getTime() < now;
    const status: Invoice["status"] =
      c.paid >= c.totalAmount && c.totalAmount > 0 ? "paid" : isOverdue ? "overdue" : "sent";
    invoices.push({
      id: proj.id,
      number: projectInvoiceNumber(proj),
      client_name: proj.name,
      amount: c.baseAmount,
      tax_amount: c.taxAmount,
      total_amount: c.totalAmount,
      paid_amount: c.paid,
      pending_amount: pending,
      currency: "INR",
      status,
      due_date: proj.event_date,
      issued_at: proj.created_at,
      paid_at: status === "paid" ? (proj.updated_at ?? null) : null,
      notes: `${proj.type || "Event"} contract for ${proj.name}`,
      source: "project",
      project_id: proj.id,
    });
  }

  invoices.sort((a, b) => new Date(b.issued_at).getTime() - new Date(a.issued_at).getTime());
  payments.sort((a, b) => new Date(b.received_at).getTime() - new Date(a.received_at).getTime());
  return { invoices, payments, supersededProjectIds: [...superseded] };
}

/** Invoices that count towards money owed and GST (issued, not void, not a draft). */
export const isLive = (i: LedgerInvoice) => i.status !== "void" && i.status !== "draft";

/**
 * Money received between two instants, net of GST: each payment scaled by its invoice's
 * base/total share, the same rule as summarizeLedger's revenueReceivedBase (which is all-time).
 * A payment not tied to a live invoice counts in full. Analytics uses this for the period, the
 * dashboard the all-time figure, so the two read from one definition (QA ISSUE-023).
 */
export function receivedBaseBetween(ledger: Ledger, fromMs: number, toMs: number): number {
  const byId = new Map(ledger.invoices.filter(isLive).map((i) => [i.id, i]));
  let sum = 0;
  for (const p of ledger.payments) {
    const t = new Date(p.received_at).getTime();
    if (isNaN(t) || t < fromMs || t >= toMs) continue;
    const inv = p.invoice_id ? byId.get(p.invoice_id) : undefined;
    const share = inv && inv.total_amount > 0 ? inv.amount / inv.total_amount : 1;
    sum += Number(p.amount) * share;
  }
  return Math.round(sum);
}

/** GSTR-1 for monthly filers is due on the 11th of the month after the invoice month. */
export function nextGstr1Due(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth() + 1, 11);
}

export function summarizeLedger(ledger: Ledger, now = Date.now()) {
  const live = ledger.invoices.filter(isLive);
  const collected30d = ledger.payments
    .filter((p) => {
      const t = new Date(p.received_at).getTime();
      return !isNaN(t) && now - t <= 30 * DAY && t <= now;
    })
    .reduce((a, p) => a + Number(p.amount), 0);
  const outstandingList = live.filter((i) => i.pending_amount > 0);
  const overdueList = outstandingList.filter((i) => i.status === "overdue");
  const paidWithDates = live.filter((i) => i.paid_at && i.status === "paid");
  const avgDaysToPay = paidWithDates.length
    ? paidWithDates.reduce(
        (a, i) => a + (new Date(i.paid_at!).getTime() - new Date(i.issued_at).getTime()) / DAY,
        0,
      ) / paidWithDates.length
    : 0;
  // Revenue = money received, net of GST (GST is a pass-through liability, not revenue).
  const receivedBase = live.reduce(
    (a, i) => a + (i.total_amount > 0 ? (i.paid_amount * i.amount) / i.total_amount : 0),
    0,
  );
  const output = live.reduce((a, i) => a + Number(i.tax_amount || 0), 0);
  const input = 0;
  return {
    collected30d,
    outstanding: outstandingList.reduce((a, i) => a + i.pending_amount, 0),
    outstandingCount: outstandingList.length,
    overdue: overdueList.reduce((a, i) => a + i.pending_amount, 0),
    overdueCount: overdueList.length,
    avgDaysToPay: Number(avgDaysToPay.toFixed(1)),
    revenueReceivedBase: Math.round(receivedBase),
    gst: {
      output,
      input,
      net: output - input,
      dueLabel: nextGstr1Due(new Date(now)).toLocaleDateString("en-IN", {
        month: "short",
        day: "numeric",
      }),
    },
  };
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Issued invoices with their GST, one row each, no duplicates; RFC 4180-escaped. */
export function gstInvoiceCsv(ledger: Ledger): string {
  const rows: unknown[][] = [
    ["Invoice", "Date", "Client", "Taxable value", "GST rate %", "GST", "Invoice value", "Status"],
  ];
  for (const i of ledger.invoices.filter(isLive)) {
    const rate = i.amount > 0 ? Math.round((i.tax_amount / i.amount) * 10000) / 100 : 0;
    rows.push([
      i.number,
      i.issued_at.slice(0, 10),
      i.client_name,
      i.amount.toFixed(2),
      rate,
      i.tax_amount.toFixed(2),
      i.total_amount.toFixed(2),
      i.status,
    ]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/** Next invoice number for the year: highest existing sequence + 1 (never reuses a number). */
export function nextInvoiceNumber(existing: string[], year: number): string {
  const prefix = `INV-${year}-`;
  const max = existing
    .filter((n) => n?.startsWith(prefix))
    .map((n) => parseInt(n.slice(prefix.length), 10))
    .filter((n) => Number.isFinite(n))
    .reduce((a, n) => Math.max(a, n), 0);
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}
