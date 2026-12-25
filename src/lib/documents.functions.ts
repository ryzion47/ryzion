/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Document (quotation / invoice) PDF generation, storage, and download.
 *
 * The renderers in ./pdf are pure (data in, bytes out). This module is the seam between them
 * and the rest of the app: it resolves the studio's branding, persists generated PDFs to
 * Backblaze under the "invoices" module (so they roll into storage_usage_by_org.document_count),
 * and exposes the download server functions the UI calls.
 *
 * Persistence to B2 is the automation, and automation is a Growth-plan capability. Below Growth
 * the "Download PDF" button still works — a PDF is generated on the fly and streamed back as
 * base64 — it just isn't stored. See generateInvoiceDocument / generateQuotationDocument.
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { buildObjectKey } from "@/storage/provider";
import { planMeetsMinimum } from "@/lib/pricing.config";
import { deriveGstRate, readInvoiceTaxMeta } from "@/lib/gst";
import { invoiceCode, projectInvoiceNumber } from "@/lib/finance-ledger";
import type { StudioParty, LineItem } from "@/lib/pdf/document-templates";

/* ────────────────────────────────────────────────────── studio identity + storage helpers */

/**
 * The studio as it appears on its own documents: workspace name, the owner's GSTIN/legal name,
 * and the logo. Resolved from the organization, never from the (possibly anonymous, at signing
 * time) caller — so it is correct whether the studio or a signing client triggers generation.
 */
export async function resolveStudioParty(admin: any, orgId: string): Promise<StudioParty> {
  const { getLogoImage } = await import("./pdf/logo");

  const { data: org } = await admin
    .from("organizations")
    .select("name")
    .eq("id", orgId)
    .maybeSingle();

  const { data: owners } = await admin
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", orgId)
    .eq("role", "owner")
    .limit(1);
  const ownerId: string | null = owners?.[0]?.user_id ?? null;

  let gstin: string | null = null;
  if (ownerId) {
    const { data: profile } = await admin
      .from("profiles")
      .select("gstin, legal_name")
      .eq("id", ownerId)
      .maybeSingle();
    gstin = profile?.gstin ?? null;
  }

  const logo = await getLogoImage(admin, orgId).catch(() => null);
  return { name: (org?.name as string) || "Studio", gstin, logo };
}

/** True when the org's plan includes the storage automation (Growth and above). */
async function orgHasAutomation(admin: any, orgId: string): Promise<boolean> {
  const { data: org } = await admin
    .from("organizations")
    .select("plan")
    .eq("id", orgId)
    .maybeSingle();
  return planMeetsMinimum(org?.plan ?? "FREE", "GROWTH");
}

/**
 * Upload generated PDF bytes to Backblaze and record a storage_assets row so the object counts
 * toward the org's document storage. Idempotent per object key: an existing row for the same
 * path is replaced rather than duplicated, so re-generating a document never double-counts.
 */
async function storeGeneratedPdf(
  admin: any,
  args: {
    orgId: string;
    ownerId: string | null;
    objectKey: string;
    bytes: Uint8Array;
    entity: string;
    entityId: string;
    originalName: string;
  },
): Promise<void> {
  const { getStorageProvider } = await import("@/storage/storage.service");
  const provider = await getStorageProvider();
  await provider.putObject(args.objectKey, args.bytes, "application/pdf");

  await admin
    .from("storage_assets")
    .delete()
    .eq("organization_id", args.orgId)
    .eq("path", args.objectKey);

  await admin.from("storage_assets").insert({
    organization_id: args.orgId,
    owner_id: args.ownerId,
    path: args.objectKey,
    original_name: args.originalName,
    mime: "application/pdf",
    bytes: args.bytes.byteLength,
    module: "invoices",
    entity: args.entity,
    entity_id: args.entityId,
    tier: "hot",
    // Not an image — the derivative pipeline has nothing to do, so skip its states outright.
    thumb_status: "skipped",
    webp_status: "skipped",
    avif_status: "skipped",
  });
}

function slugForFile(s: string): string {
  return (s || "document").replace(/[^\w.-]/g, "_").slice(0, 60);
}

/* ────────────────────────────────────────────────────── quote numbering */

/**
 * The stable, per-org, human-facing quotation number (QUO-YYYY-NNNN). Minted on first render
 * and persisted, so a quotation keeps one number across regenerations and versions read it back.
 */
export async function ensureQuoteNumber(admin: any, proposal: any): Promise<string> {
  if (proposal.quote_number) return proposal.quote_number as string;

  const { count } = await admin
    .from("crm_proposals")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", proposal.organization_id)
    .not("quote_number", "is", null);

  const seq = (count ?? 0) + 1;
  const number = `QUO-${new Date().getFullYear()}-${String(seq).padStart(4, "0")}`;
  await admin.from("crm_proposals").update({ quote_number: number }).eq("id", proposal.id);
  return number;
}

/* ────────────────────────────────────────────────────── quotation document */

function proposalItems(raw: any): LineItem[] {
  const arr = Array.isArray(raw) ? raw : [];
  return arr.map((it: any) => ({
    description: String(it?.description ?? it?.name ?? "Item"),
    quantity: it?.quantity ?? null,
    unit: it?.unit ?? null,
    rate: it?.rate ?? null,
    amount: Number(it?.amount ?? 0),
  }));
}

/**
 * Render a quotation to PDF bytes. When `persist` is true (Growth automation, or an
 * opportunistic re-store on manual download by a Growth studio) the PDF is also written to B2
 * and the proposal's pdf_object_key is updated.
 */
export async function generateQuotationDocument(
  admin: any,
  proposal: any,
  opts: { persist: boolean; withSignature?: boolean },
): Promise<{ bytes: Uint8Array; filename: string; quoteNumber: string }> {
  const { renderQuotationPdf } = await import("./pdf/document-templates");
  const orgId = proposal.organization_id as string;
  const studio = await resolveStudioParty(admin, orgId);
  const quoteNumber = await ensureQuoteNumber(admin, proposal);

  const bytes = renderQuotationPdf({
    studio,
    quoteNumber,
    title: proposal.title,
    clientName: proposal.client_name,
    clientEmail: proposal.client_email,
    clientPhone: proposal.client_phone,
    companyName: proposal.company_name,
    companyAddress: proposal.company_address,
    companyGstin: proposal.company_gstin,
    items: proposalItems(proposal.items),
    subtotal: Number(proposal.subtotal ?? 0),
    gstEnabled: !!proposal.gst_enabled,
    gstRate: Number(proposal.gst_rate ?? 0),
    gstAmount: Number(proposal.gst_amount ?? 0),
    totalAmount: Number(proposal.total_amount ?? 0),
    notes: proposal.notes,
    terms: proposal.terms_conditions,
    validUntil: proposal.valid_until,
    issuedAt: proposal.created_at ?? new Date().toISOString(),
    signature:
      opts.withSignature && proposal.signature_name
        ? {
            name: proposal.signature_name,
            signedAt: proposal.signed_at ?? new Date().toISOString(),
          }
        : null,
  });

  const filename = `${slugForFile(quoteNumber)}.pdf`;

  if (opts.persist) {
    const objectKey = buildObjectKey({
      tenantId: orgId,
      module: "invoices",
      entity: "quotation",
      entityId: proposal.id,
      filename,
    });
    await storeGeneratedPdf(admin, {
      orgId,
      ownerId: null,
      objectKey,
      bytes,
      entity: "quotation",
      entityId: proposal.id,
      originalName: filename,
    });
    await admin
      .from("crm_proposals")
      .update({ pdf_object_key: objectKey, pdf_generated_at: new Date().toISOString() })
      .eq("id", proposal.id);
  }

  return { bytes, filename, quoteNumber };
}

/* ────────────────────────────────────────────────────── invoice document */

type ResolvedInvoice = {
  kind: "invoice" | "project";
  id: string;
  orgId: string | null;
  ownerId: string | null;
  clientName: string;
  projectName: string | null;
  amount: number;
  taxAmount: number;
  totalAmount: number;
  issuedAt: string;
  dueDate: string | null;
  notes: string | null;
  number: string;
  payments: Array<{ method: string; reference: string | null; amount: number; receivedAt: string }>;
  /** invoices.metadata: client GSTIN, place of supply, SAC (ISSUE-044). */
  metadata?: unknown;
};

/**
 * Resolve an invoice id to the data a PDF needs. Mirrors getInvoiceWithPayments: the id is a
 * real invoices row, or — for a signed booking — a project the finance view derives an invoice
 * from. The two share a shape here so the renderer never has to care which it was.
 */
async function resolveInvoiceForPdf(
  admin: any,
  invoiceId: string,
): Promise<ResolvedInvoice | null> {
  const { data: inv } = await admin.from("invoices").select("*").eq("id", invoiceId).maybeSingle();

  if (inv) {
    const { data: pays } = await admin
      .from("payments")
      .select("*")
      .eq("invoice_id", invoiceId)
      .order("received_at", { ascending: true });

    // owner_id → current_organization_id for storage scoping.
    const { data: ownerProfile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", inv.owner_id)
      .maybeSingle();

    return {
      kind: "invoice",
      id: inv.id,
      orgId: ownerProfile?.current_organization_id ?? null,
      ownerId: inv.owner_id,
      clientName: inv.client_name,
      projectName: null,
      amount: Number(inv.amount),
      taxAmount: Number(inv.tax_amount || 0),
      totalAmount: Number(inv.amount) + Number(inv.tax_amount || 0),
      issuedAt: inv.issued_at,
      dueDate: inv.due_date,
      notes: inv.notes,
      number: inv.number,
      metadata: inv.metadata,
      payments: (pays ?? []).map((p: any) => ({
        method: p.method || "manual",
        reference: p.reference,
        amount: Number(p.amount),
        receivedAt: p.received_at || p.created_at,
      })),
    };
  }

  const { data: proj } = await admin.from("projects").select("*").eq("id", invoiceId).maybeSingle();
  if (!proj) return null;

  let notesData: any = null;
  if (proj.notes) {
    try {
      notesData = typeof proj.notes === "string" ? JSON.parse(proj.notes) : proj.notes;
    } catch {
      notesData = null;
    }
  }

  const budget = Number(proj.budget_inr || 0);
  const splits = notesData?.payments?.splits || [];
  const taxPct = Number(notesData?.payments?.tax_pct ?? notesData?.gst_rate ?? 0);
  const gstType =
    notesData?.payments?.gst_type || notesData?.gst_type || (taxPct > 0 ? "exclusive" : "none");

  const taxAmount =
    gstType === "none" || taxPct <= 0
      ? 0
      : gstType === "inclusive"
        ? Math.round((budget - budget / (1 + taxPct / 100)) * 100) / 100
        : Math.round(budget * (taxPct / 100) * 100) / 100;
  const baseAmount =
    gstType === "inclusive" ? Math.round((budget / (1 + taxPct / 100)) * 100) / 100 : budget;

  const receivedSplits = splits.filter((s: any) => s.status === "Received");
  const numberSlug = projectInvoiceNumber(proj);

  const { data: ownerProfile } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", proj.owner_id)
    .maybeSingle();

  return {
    kind: "project",
    id: proj.id,
    orgId: ownerProfile?.current_organization_id ?? null,
    ownerId: proj.owner_id,
    clientName: proj.name,
    projectName: proj.name,
    amount: baseAmount,
    taxAmount,
    totalAmount: baseAmount + taxAmount,
    issuedAt: proj.created_at,
    dueDate: proj.event_date,
    notes: `${proj.type || "Event"} contract for ${proj.name}`,
    number: numberSlug,
    payments: receivedSplits.map((s: any, idx: number) => ({
      method: s.mode || "UPI",
      reference: `PROJ-${invoiceCode(proj.name, proj.id)}-M${idx + 1}`,
      amount: Number(s.amount || 0),
      receivedAt: s.received_at || s.due_date || proj.created_at,
    })),
  };
}

/**
 * Render an invoice to PDF bytes from an already-resolved record. When `persist` is true the PDF
 * is stored to B2 and the source row's pdf_object_key is updated (invoices row or project row,
 * matching where the invoice actually lives).
 */
export async function generateInvoiceDocumentFrom(
  admin: any,
  resolved: ResolvedInvoice,
  opts: { persist: boolean },
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { renderInvoicePdf } = await import("./pdf/document-templates");
  if (!resolved.orgId) throw new Error("Invoice has no organization for branding/storage.");
  const studio = await resolveStudioParty(admin, resolved.orgId);
  const gstRate = deriveGstRate(resolved.amount, resolved.taxAmount);

  const bytes = renderInvoicePdf({
    studio,
    number: resolved.number,
    clientName: resolved.clientName,
    projectName: resolved.projectName,
    amount: resolved.amount,
    taxAmount: resolved.taxAmount,
    gstRate,
    totalAmount: resolved.totalAmount,
    issuedAt: resolved.issuedAt,
    dueDate: resolved.dueDate,
    notes: resolved.notes,
    payments: resolved.payments,
    tax: readInvoiceTaxMeta(resolved.metadata),
  });

  const filename = `${slugForFile(resolved.number)}.pdf`;

  if (opts.persist) {
    const objectKey = buildObjectKey({
      tenantId: resolved.orgId,
      module: "invoices",
      entity: "invoice",
      entityId: resolved.id,
      filename,
    });
    await storeGeneratedPdf(admin, {
      orgId: resolved.orgId,
      ownerId: resolved.ownerId,
      objectKey,
      bytes,
      entity: "invoice",
      entityId: resolved.id,
      originalName: filename,
    });
    const table = resolved.kind === "invoice" ? "invoices" : "projects";
    await admin
      .from(table)
      .update({ pdf_object_key: objectKey, pdf_generated_at: new Date().toISOString() })
      .eq("id", resolved.id);
  }

  return { bytes, filename };
}

/* ────────────────────────────────────────────────────── automation entry point (signing) */

/**
 * Called from confirmProposalBooking after a proposal is signed. Growth-gated and honours the
 * owner's auto_invoicing preference. Generates and stores BOTH the final signed quotation and
 * the booking invoice (keyed to the project the signing created). Never throws into the signing
 * flow: a storage hiccup must not fail an accepted booking, so failures are swallowed.
 */
export async function autoGenerateBookingDocuments(
  admin: any,
  args: { proposalId: string; projectId: string | null },
): Promise<void> {
  try {
    const { data: proposal } = await admin
      .from("crm_proposals")
      .select("*")
      .eq("id", args.proposalId)
      .maybeSingle();
    if (!proposal) return;

    const orgId = proposal.organization_id as string;
    if (!(await orgHasAutomation(admin, orgId))) return;

    // Respect the studio owner's auto_invoicing toggle (default on).
    const { data: owners } = await admin
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", orgId)
      .eq("role", "owner")
      .limit(1);
    const ownerId = owners?.[0]?.user_id ?? null;
    if (ownerId) {
      const { data: prof } = await admin
        .from("profiles")
        .select("preferences")
        .eq("id", ownerId)
        .maybeSingle();
      if (prof?.preferences?.auto_invoicing === false) return;
    }

    // 1. Signed quotation.
    await generateQuotationDocument(admin, proposal, { persist: true, withSignature: true });

    // 2. Booking invoice (keyed to the project created by signing).
    if (args.projectId) {
      const resolved = await resolveInvoiceForPdf(admin, args.projectId);
      if (resolved) await generateInvoiceDocumentFrom(admin, resolved, { persist: true });
    }
  } catch (err) {
    console.warn("[documents] auto-generate on signing failed:", (err as any)?.message);
  }
}

/* ────────────────────────────────────────────────────── download server functions */

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

/** Download (and, for Growth studios, persist) the current invoice PDF. */
export const downloadInvoicePdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ invoiceId: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Scope: the caller must own the invoice/project. resolveInvoiceForPdf returns ownerId.
    const resolved = await resolveInvoiceForPdf(admin, data.invoiceId);
    if (!resolved) throw new Error("Invoice not found");
    if (resolved.ownerId && resolved.ownerId !== context.userId) {
      // Allow org members of the same org, not just the literal owner.
      const { data: prof } = await admin
        .from("profiles")
        .select("current_organization_id")
        .eq("id", context.userId)
        .maybeSingle();
      if (!prof?.current_organization_id || prof.current_organization_id !== resolved.orgId) {
        throw new Error("Not authorised for this invoice");
      }
    }

    const persist = resolved.orgId ? await orgHasAutomation(admin, resolved.orgId) : false;
    const { bytes, filename } = await generateInvoiceDocumentFrom(admin, resolved, { persist });
    return { base64: toBase64(bytes), filename, stored: persist };
  });

/**
 * Storage rollup for generated documents (module "invoices"): how many quotation/invoice PDFs
 * this studio has stored and their total bytes. Powers the "Invoices & Quotations" storage line.
 */
export const getDocumentStorageSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: prof } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", context.userId)
      .maybeSingle();
    const orgId: string | null = prof?.current_organization_id ?? null;
    if (!orgId) return { count: 0, bytes: 0, quotations: 0, invoices: 0 };

    const { data: rows } = await admin
      .from("storage_assets")
      .select("bytes, entity")
      .eq("organization_id", orgId)
      .eq("module", "invoices");

    let bytes = 0;
    let quotations = 0;
    let invoices = 0;
    for (const r of rows ?? []) {
      bytes += Number(r.bytes || 0);
      if (r.entity === "quotation") quotations += 1;
      else invoices += 1;
    }
    return { count: (rows ?? []).length, bytes, quotations, invoices };
  });

/** Download (and, for Growth studios, persist) the current quotation PDF. */
export const downloadQuotationPdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ proposalId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: proposal } = await admin
      .from("crm_proposals")
      .select("*")
      .eq("id", data.proposalId)
      .maybeSingle();
    if (!proposal) throw new Error("Quotation not found");

    // Caller must belong to the proposal's org.
    const { data: prof } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", context.userId)
      .maybeSingle();
    if (prof?.current_organization_id !== proposal.organization_id) {
      throw new Error("Not authorised for this quotation");
    }

    const persist = await orgHasAutomation(admin, proposal.organization_id);
    const withSignature = proposal.status === "accepted" || !!proposal.signed_at;
    const { bytes, filename } = await generateQuotationDocument(admin, proposal, {
      persist,
      withSignature,
    });
    return { base64: toBase64(bytes), filename, stored: persist };
  });
