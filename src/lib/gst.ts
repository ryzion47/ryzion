/**
 * GST arithmetic for proposals.
 *
 * Amounts are stored **exclusive**: `subtotal` is the pre-tax sum of the line items,
 * `gstAmount` is the tax on its own, and `totalAmount` is their sum. Nothing anywhere
 * back-computes tax out of a gross figure, so a proposal can be re-rendered from the three
 * stored columns without knowing how it was produced.
 *
 * The rate is a percentage (18 means 18%), matching `crm_proposals.gst_rate` and its CHECK.
 * It used to be a `0.18` literal in the proposal builder with the string "18%" duplicated
 * across three views, which meant a studio on the 5% or 12% slab had no way to bill correctly.
 */

export const DEFAULT_GST_RATE = 18;

export type ProposalTotals = {
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
};

/** Round to paise. Money is never carried at full float precision past this point. */
function toPaise(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeGstAmount(subtotal: number, enabled: boolean, ratePct: number): number {
  // The toggle wins over the rate: GST off is zero tax even if a rate is still in the field,
  // so switching it off never leaves a stale amount on the proposal.
  if (!enabled) return 0;
  if (!Number.isFinite(subtotal) || !Number.isFinite(ratePct)) return 0;
  return toPaise(subtotal * (ratePct / 100));
}

export function computeProposalTotals(
  subtotal: number,
  enabled: boolean,
  ratePct: number,
): ProposalTotals {
  // computeGstAmount already refuses to return NaN, but a non-finite subtotal would still
  // carry straight through to totalAmount and be written to a NUMERIC column as NaN. These
  // three numbers are saved verbatim, so the guard belongs here and not at the call site.
  const safeSubtotal = Number.isFinite(subtotal) ? subtotal : 0;
  const gstAmount = computeGstAmount(safeSubtotal, enabled, ratePct);
  return {
    subtotal: safeSubtotal,
    gstAmount,
    totalAmount: toPaise(safeSubtotal + gstAmount),
  };
}

/**
 * `invoices` stores tax as an amount with no rate column, so the printed rate on an invoice
 * is derived from what was actually charged. Returns a percentage, one decimal place.
 */
export function deriveGstRate(netAmount: number, taxAmount: number): number {
  if (!Number.isFinite(netAmount) || netAmount <= 0) return 0;
  return Math.round((taxAmount / netAmount) * 1000) / 10;
}

export type GstType = "none" | "inclusive" | "exclusive";

export type PaymentBreakdown = {
  baseAmount: number;
  taxAmount: number;
  totalWithTax: number;
  taxPct: number;
  gstType: GstType;
};

/**
 * The single source of truth for a project's payment tax breakdown, shared by the studio
 * Payments tab and the client portal so the two can never show different numbers again.
 *
 * `gst_type` decides the meaning of `total_amount`: `none` charges no tax at all (whatever the
 * rate field says); `inclusive` treats the total as already containing the tax and backs the
 * base out of it; `exclusive` adds the tax on top. The rate is a percentage (18 = 18%).
 *
 * The client portal previously hard-coded `total * 0.18` and the label "Tax (18%)", which
 * showed a phantom ₹18,000 on a project the studio had set to No GST. Both sides call this now.
 */
export function computePaymentBreakdown(
  totalAmount: number,
  taxPct: number,
  gstType: GstType | string | null | undefined,
): PaymentBreakdown {
  const total = Number.isFinite(totalAmount) ? Number(totalAmount) : 0;
  const pct = Number.isFinite(taxPct) ? Number(taxPct) : 0;
  const type: GstType =
    gstType === "none" || gstType === "inclusive" || gstType === "exclusive"
      ? gstType
      : "exclusive";

  if (type === "none" || pct <= 0) {
    return { baseAmount: total, taxAmount: 0, totalWithTax: total, taxPct: 0, gstType: "none" };
  }
  if (type === "inclusive") {
    const base = total / (1 + pct / 100);
    return {
      baseAmount: toPaise(base),
      taxAmount: toPaise(total - base),
      totalWithTax: total,
      taxPct: pct,
      gstType: "inclusive",
    };
  }
  const tax = total * (pct / 100);
  return {
    baseAmount: total,
    taxAmount: toPaise(tax),
    totalWithTax: toPaise(total + tax),
    taxPct: pct,
    gstType: "exclusive",
  };
}

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Upper-cased with spaces removed, the way a GSTIN is written on an invoice. */
export function normalizeGstin(v: string): string {
  return v.replace(/\s+/g, "").toUpperCase();
}

/**
 * Why a GSTIN can't be right, or null when it checks out: 15 characters (2-digit state code,
 * PAN, entity number, "Z", check character) with a valid mod-36 checksum. Invalid GSTINs used to
 * save and print on tax invoices (QA 24 Dec, ISSUE-020).
 */
export function gstinProblem(raw: string): string | null {
  const v = normalizeGstin(raw);
  if (v.length !== 15) return "A GSTIN has 15 characters, like 27AAPFU0939F1ZV.";
  if (!GSTIN_SHAPE.test(v))
    return "That doesn't look like a GSTIN. Check it against your GST certificate.";
  const state = Number(v.slice(0, 2));
  if (!((state >= 1 && state <= 38) || state === 97 || state === 99)) {
    return "The first two digits should be your state code (01 to 38).";
  }
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = GSTIN_CHARS.indexOf(v[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  const check = GSTIN_CHARS[(36 - (sum % 36)) % 36];
  if (check !== v[14]) return "This GSTIN's last character doesn't match. Check for a typo.";
  return null;
}
