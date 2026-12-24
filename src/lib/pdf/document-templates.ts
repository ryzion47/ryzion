/**
 * Branded PDF renderers for quotations and invoices.
 *
 * Server-only (imports jspdf). Pure functions: data in, PDF bytes out — so the same code path
 * serves both the Growth-plan automation (auto-generate on signing) and the manual
 * "Download PDF" button. Never import this from client code; call it from a server function.
 *
 * Currency is printed as "Rs." rather than the ₹ glyph: jsPDF's built-in Helvetica is a
 * WinAnsi font with no U+20B9, so ₹ would render as a missing box. "Rs." is unambiguous and
 * renders everywhere without embedding a custom font.
 */

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { LogoImage } from "./logo";
import { placeOfSupplyLabel, splitGst, stateCodeFromGstin, type InvoiceTaxMeta } from "../gst";

const MARGIN = 40;
const PAGE_W = 595.28; // A4 width in pt
type RGB = [number, number, number];
const INK: RGB = [17, 24, 39]; // near-black
const MUTED: RGB = [107, 114, 128]; // gray-500
const ACCENT: RGB = [79, 70, 229]; // indigo-600
const WHITE: RGB = [255, 255, 255];
const RULE: RGB = [229, 231, 235];
const CHIP: RGB = [243, 244, 246];

// jsPDF's set*Color overloads don't accept a spread tuple cleanly, so pass channels explicitly.
const ink = (doc: jsPDF, c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
const draw = (doc: jsPDF, c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);

export type LineItem = {
  description: string;
  quantity?: number | null;
  unit?: string | null;
  rate?: number | null;
  amount: number;
};

export type StudioParty = {
  name: string;
  gstin?: string | null;
  logo?: LogoImage | null;
};

export type QuotationPdfData = {
  studio: StudioParty;
  quoteNumber: string;
  title?: string | null;
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  companyName?: string | null;
  companyAddress?: string | null;
  companyGstin?: string | null;
  items: LineItem[];
  subtotal: number;
  gstEnabled: boolean;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  notes?: string | null;
  terms?: string | null;
  validUntil?: string | null;
  issuedAt: string;
  signature?: { name: string; signedAt: string } | null;
};

export type InvoicePdfData = {
  studio: StudioParty;
  number: string;
  clientName: string;
  projectName?: string | null;
  amount: number;
  taxAmount: number;
  gstRate: number;
  totalAmount: number;
  issuedAt: string;
  dueDate?: string | null;
  notes?: string | null;
  payments: Array<{
    method: string;
    reference?: string | null;
    amount: number;
    receivedAt: string;
  }>;
  /** Client GSTIN, place of supply and SAC, when the invoice has them (ISSUE-044). */
  tax?: InvoiceTaxMeta;
};

function money(n: number): string {
  return (
    "Rs. " +
    new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number.isFinite(n) ? n : 0)
  );
}

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Shared letterhead. Returns the Y coordinate to continue below the header rule. */
function drawHeader(
  doc: jsPDF,
  studio: StudioParty,
  docLabel: string,
  docNumber: string,
  issuedAt: string,
): number {
  let leftY = MARGIN;

  if (studio.logo) {
    try {
      // Fit inside a 130x46 box, preserving nothing fancy — jsPDF scales to the given w/h.
      doc.addImage(studio.logo.dataUri, studio.logo.format, MARGIN, leftY, 120, 42);
      leftY += 42 + 8;
    } catch {
      // fall through to text name
    }
  }

  ink(doc, INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(studio.name || "Studio", MARGIN, leftY + 12);
  let subY = leftY + 12;
  if (studio.gstin) {
    subY += 14;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    ink(doc, MUTED);
    doc.text(`GSTIN: ${studio.gstin}`, MARGIN, subY);
  }

  // Right column: document label, number, date.
  const rightX = PAGE_W - MARGIN;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  ink(doc, ACCENT);
  doc.text(docLabel.toUpperCase(), rightX, MARGIN + 4, { align: "right" });
  ink(doc, INK);
  doc.setFontSize(15);
  doc.text(docNumber, rightX, MARGIN + 22, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(doc, MUTED);
  doc.text(`Date: ${fmtDate(issuedAt)}`, rightX, MARGIN + 38, { align: "right" });

  const headerBottom = Math.max(subY, MARGIN + 42) + 16;
  draw(doc, RULE);
  doc.line(MARGIN, headerBottom, PAGE_W - MARGIN, headerBottom);
  return headerBottom + 22;
}

/** Two-column party block: "From / Billed To" style. Returns the Y below it. */
function drawParties(doc: jsPDF, y: number, rightLabel: string, rightLines: string[]): number {
  const rightX = PAGE_W - MARGIN;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  ink(doc, MUTED);
  doc.text(rightLabel.toUpperCase(), rightX, y, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  ink(doc, INK);
  let ry = y + 15;
  for (const line of rightLines.filter(Boolean)) {
    doc.text(line, rightX, ry, { align: "right" });
    ry += 13;
  }
  return ry + 10;
}

function drawTotals(
  doc: jsPDF,
  y: number,
  rows: Array<{ label: string; value: string; strong?: boolean }>,
): number {
  const rightX = PAGE_W - MARGIN;
  const labelX = PAGE_W - MARGIN - 170;
  let ty = y;
  for (const r of rows) {
    doc.setFont("helvetica", r.strong ? "bold" : "normal");
    doc.setFontSize(r.strong ? 12 : 10);
    ink(doc, r.strong ? INK : MUTED);
    doc.text(r.label, labelX, ty);
    ink(doc, INK);
    doc.text(r.value, rightX, ty, { align: "right" });
    ty += r.strong ? 20 : 16;
  }
  return ty;
}

function drawNotes(doc: jsPDF, y: number, label: string, body?: string | null): number {
  if (!body || !body.trim()) return y;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  ink(doc, MUTED);
  doc.text(label.toUpperCase(), MARGIN, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  ink(doc, INK);
  const lines = doc.splitTextToSize(body.trim(), PAGE_W - MARGIN * 2);
  doc.text(lines, MARGIN, y + 14);
  return y + 14 + lines.length * 12 + 12;
}

function drawFooter(doc: jsPDF, studioName: string) {
  const y = 800;
  draw(doc, RULE);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  ink(doc, MUTED);
  doc.text(`Thank you for choosing ${studioName}.  Generated by Ryzion OS.`, PAGE_W / 2, y + 16, {
    align: "center",
  });
}

export function renderQuotationPdf(data: QuotationPdfData): Uint8Array {
  const doc = new jsPDF({ unit: "pt", format: "a4" });

  let y = drawHeader(doc, data.studio, "Quotation", data.quoteNumber, data.issuedAt);

  const clientLines = [
    data.clientName,
    data.companyName || "",
    data.companyAddress || "",
    data.companyGstin ? `GSTIN: ${data.companyGstin}` : "",
    data.clientEmail || "",
    data.clientPhone || "",
    data.validUntil ? `Valid until: ${fmtDate(data.validUntil)}` : "",
  ];
  y = drawParties(doc, y, "Prepared For", clientLines);

  if (data.title) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    ink(doc, INK);
    doc.text(data.title, MARGIN, y);
    y += 18;
  }

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    head: [["Description", "Qty", "Rate", "Amount"]],
    body: data.items.map((it) => [
      it.description + (it.unit ? `  (${it.unit})` : ""),
      it.quantity != null ? String(it.quantity) : "",
      it.rate != null ? money(it.rate) : "",
      money(it.amount),
    ]),
    styles: { font: "helvetica", fontSize: 9, cellPadding: 6, textColor: INK },
    headStyles: { fillColor: ACCENT, textColor: WHITE, fontSize: 8 },
    columnStyles: {
      1: { halign: "right", cellWidth: 50 },
      2: { halign: "right", cellWidth: 90 },
      3: { halign: "right", cellWidth: 100 },
    },
  });

  y = (doc as any).lastAutoTable.finalY + 20;

  const totalsRows = [{ label: "Subtotal", value: money(data.subtotal) }];
  if (data.gstEnabled) {
    totalsRows.push({ label: `GST (${data.gstRate}%)`, value: money(data.gstAmount) });
  }
  totalsRows.push({ label: "Total", value: money(data.totalAmount), strong: true } as any);
  y = drawTotals(doc, y, totalsRows) + 14;

  y = drawNotes(doc, y, "Notes", data.notes);
  y = drawNotes(doc, y, "Terms & Conditions", data.terms);

  // Signature block for an accepted/signed quotation.
  if (data.signature) {
    y = Math.max(y, 700);
    draw(doc, ACCENT);
    doc.line(MARGIN, y, MARGIN + 200, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    ink(doc, INK);
    doc.text(data.signature.name, MARGIN, y + 15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    ink(doc, MUTED);
    doc.text(`Accepted digitally on ${fmtDate(data.signature.signedAt)}`, MARGIN, y + 28);
  }

  drawFooter(doc, data.studio.name);
  return new Uint8Array(doc.output("arraybuffer"));
}

export function renderInvoicePdf(data: InvoicePdfData): Uint8Array {
  const doc = new jsPDF({ unit: "pt", format: "a4" });

  const totalPaid = data.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const balance = Math.max(0, data.totalAmount - totalPaid);
  const label =
    totalPaid > 0 && balance === 0
      ? "Tax Invoice & Receipt"
      : totalPaid > 0
        ? "Invoice & Receipt"
        : "Tax Invoice";

  let y = drawHeader(doc, data.studio, label, data.number, data.issuedAt);

  const placeOfSupply = data.tax?.place_of_supply || stateCodeFromGstin(data.studio.gstin);
  y = drawParties(doc, y, "Billed To", [
    data.clientName,
    data.tax?.client_gstin ? `GSTIN: ${data.tax.client_gstin}` : "",
    placeOfSupplyLabel(placeOfSupply)
      ? `Place of supply: ${placeOfSupplyLabel(placeOfSupply)}`
      : "",
    data.projectName ? `Project: ${data.projectName}` : "",
    data.dueDate ? `Due: ${fmtDate(data.dueDate)}` : "",
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN },
    head: [["Description", "SAC", { content: "Amount", styles: { halign: "right" } }]],
    body: [
      [
        "Professional Photography & Event Management Services" +
          (data.projectName ? `\n${data.projectName}` : ""),
        data.tax?.sac || "—",
        money(data.amount),
      ],
    ],
    styles: { font: "helvetica", fontSize: 9, cellPadding: 6, textColor: INK },
    headStyles: { fillColor: ACCENT, textColor: WHITE, fontSize: 8 },
    columnStyles: { 1: { cellWidth: 70 }, 2: { halign: "right", cellWidth: 120 } },
  });

  y = (doc as any).lastAutoTable.finalY + 20;

  const totalsRows: Array<{ label: string; value: string; strong?: boolean }> = [
    { label: "Taxable value", value: money(data.amount) },
  ];
  // CGST + SGST inside the studio's state, IGST across states.
  for (const line of splitGst({
    taxAmount: data.taxAmount,
    ratePct: data.gstRate,
    studioGstin: data.studio.gstin,
    placeOfSupply,
  }).lines) {
    totalsRows.push({ label: line.label, value: money(line.amount) });
  }
  totalsRows.push({ label: "Total", value: money(data.totalAmount), strong: true });
  if (totalPaid > 0) {
    totalsRows.push({ label: "Paid", value: `- ${money(totalPaid)}` });
    totalsRows.push({ label: "Balance Due", value: money(balance), strong: true });
  }
  y = drawTotals(doc, y, totalsRows) + 16;

  // Payment history.
  if (data.payments.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    ink(doc, MUTED);
    doc.text("RECORDED PAYMENTS", MARGIN, y);
    y += 10;
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN },
      head: [["Date", "Method", "Reference", "Amount"]],
      body: data.payments.map((p) => [
        fmtDate(p.receivedAt),
        p.method.replace("razorpay_", "").replace("_", " "),
        p.reference || "—",
        money(p.amount),
      ]),
      styles: { font: "helvetica", fontSize: 8, cellPadding: 5, textColor: INK },
      headStyles: { fillColor: CHIP, textColor: MUTED, fontSize: 7 },
      columnStyles: { 3: { halign: "right" } },
    });
    y = (doc as any).lastAutoTable.finalY + 16;
  }

  y = drawNotes(doc, y, "Notes", data.notes);

  drawFooter(doc, data.studio.name);
  return new Uint8Array(doc.output("arraybuffer"));
}
