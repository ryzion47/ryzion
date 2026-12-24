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

/* ---------- Tax invoice details (QA 24 Dec run 2, ISSUE-044) ---------- */

/** GST state and union-territory codes, as the first two digits of a GSTIN. */
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
};

/**
 * States for a dropdown, by name. Don't list GST_STATES with Object.entries: JS puts
 * number-like keys ("10"–"38") before "01"–"09", which pushed Delhi, UP, Punjab and the
 * rest of 01–09 to the bottom of the list.
 */
export const GST_STATE_OPTIONS: { code: string; name: string }[] = Object.keys(GST_STATES)
  .map((code) => ({ code, name: GST_STATES[code] }))
  .sort((a, b) => a.name.localeCompare(b.name));

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function isValidGstin(gstin: string | null | undefined): boolean {
  const g = (gstin ?? "").trim().toUpperCase();
  return GSTIN_RE.test(g) && g.slice(0, 2) in GST_STATES;
}

/** The state code a GSTIN is registered in, or null. */
export function stateCodeFromGstin(gstin: string | null | undefined): string | null {
  const code = (gstin ?? "").trim().slice(0, 2);
  return /^\d{2}$/.test(code) && code in GST_STATES ? code : null;
}

export function placeOfSupplyLabel(code: string | null | undefined): string | null {
  return code && GST_STATES[code] ? `${GST_STATES[code]} (${code})` : null;
}

/**
 * SAC for the studio's main service. Only the codes we are sure of are filled in; anything
 * else is left for the studio to type. 998383: event photography and videography.
 * 998596: events, exhibitions and conventions organisation and assistance.
 */
export function defaultSacFor(businessType: string | null | undefined): string {
  switch (businessType) {
    case "photography":
    case "videography":
    case undefined:
    case null:
    case "":
      return "998383";
    case "planner":
    case "event_company":
    case "corporate":
      return "998596";
    default:
      return "";
  }
}

export type GstLine = { label: string; amount: number };

/**
 * Splits the tax on an invoice the way an Indian tax invoice shows it: CGST + SGST (half
 * each) when the place of supply is the studio's own state, IGST when it is another state.
 * With no studio GSTIN or no place of supply, the supply is treated as intra-state.
 */
export function splitGst(opts: {
  taxAmount: number;
  ratePct: number;
  studioGstin?: string | null;
  placeOfSupply?: string | null;
}): { interState: boolean; lines: GstLine[] } {
  const tax = toPaise(Number(opts.taxAmount) || 0);
  if (tax <= 0) return { interState: false, lines: [] };
  const studioState = stateCodeFromGstin(opts.studioGstin);
  const pos = opts.placeOfSupply || studioState;
  const interState = !!(studioState && pos && pos !== studioState);
  const rate = Number(opts.ratePct) || 0;
  if (interState) return { interState, lines: [{ label: `IGST (${rate}%)`, amount: tax }] };
  const half = Math.round((rate / 2) * 100) / 100;
  const cgst = toPaise(tax / 2);
  return {
    interState,
    lines: [
      { label: `CGST (${half}%)`, amount: cgst },
      { label: `SGST (${half}%)`, amount: toPaise(tax - cgst) },
    ],
  };
}

/** Tax details stored on `invoices.metadata`. */
export type InvoiceTaxMeta = {
  client_gstin?: string | null;
  place_of_supply?: string | null;
  sac?: string | null;
};

export function readInvoiceTaxMeta(metadata: unknown): InvoiceTaxMeta {
  const m = (metadata && typeof metadata === "object" ? metadata : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    client_gstin: str(m.client_gstin),
    place_of_supply: str(m.place_of_supply),
    sac: str(m.sac),
  };
}
