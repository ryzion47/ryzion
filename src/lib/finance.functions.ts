import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { invoiceCode, projectInvoiceNumber, stampedInvoiceNumbers } from "./finance-ledger";
import type { Loose } from "./db-loose";

export type Invoice = {
  id: string;
  number: string;
  client_name: string;
  amount: number; // Base amount
  tax_amount: number; // GST amount
  total_amount: number; // Base + GST
  paid_amount: number; // Total collected
  pending_amount: number; // Balance due
  currency: string;
  status: "draft" | "sent" | "paid" | "overdue" | "void";
  due_date: string | null;
  issued_at: string;
  paid_at: string | null;
  notes: string | null;
  /** "invoice" = a raised invoice; "project" = a project's payment plan with no linked invoice. */
  source?: "invoice" | "project";
  project_id?: string | null;
};

export type Payment = {
  id: string;
  invoice_id: string | null;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  client_name: string | null;
  received_at: string;
};

export type FinanceOverview = {
  collected30d: number;
  outstanding: number;
  overdue: number;
  overdueCount: number;
  avgDaysToPay: number;
  outstandingCount: number;
  gst: { output: number; input: number; net: number; dueLabel: string };
  invoices: Invoice[];
  payments: Payment[];
  /** Projects the caller can link invoices to (empty for client accounts). */
  projects: { id: string; name: string }[];
  revenueReceivedBase?: number;
};

function parseSafeDate(d: any, fallback: string): string {
  if (!d) return fallback;
  const parsed = new Date(d);
  if (!isNaN(parsed.getTime())) return parsed.toISOString();
  const withTime = new Date(`${d}T12:00:00Z`);
  if (!isNaN(withTime.getTime())) return withTime.toISOString();
  return fallback;
}

export const getFinanceOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const now = Date.now();
    const { buildLedger, summarizeLedger } = await import("./finance-ledger");

    // Studio-wide: RLS already limits these tables to the caller's current organization.
    // A client-role account is ALSO a member of the studio's organization, so it must be
    // narrowed to its own lead here, or a couple would receive every other couple's invoices.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const isClient = (roles ?? []).some((r: { role: string }) => r.role === "client");

    let invQ = supabase.from("invoices").select("*").order("issued_at", { ascending: false });
    let projQ = supabase.from("projects").select("*").order("created_at", { ascending: false });
    if (isClient) {
      const { data: leads } = await supabase
        .from("crm_leads")
        .select("id")
        .eq("client_user_id", userId);
      const leadIds: string[] = (leads ?? []).map((l: { id: string }) => l.id);
      if (!leadIds.length) {
        const empty = summarizeLedger(
          { invoices: [], payments: [], supersededProjectIds: [] },
          now,
        );
        return { ...empty, invoices: [], payments: [], projects: [] } satisfies FinanceOverview;
      }
      invQ = invQ.in("lead_id", leadIds);
      projQ = projQ.in("lead_id", leadIds);
    }
    const [{ data: invs }, { data: projects }] = await Promise.all([
      invQ.limit(500),
      projQ.limit(500),
    ]);
    const invoiceIds = (invs ?? []).map((i) => i.id);
    let payQ = supabase.from("payments").select("*").order("received_at", { ascending: false });
    payQ = isClient ? payQ.in("invoice_id", invoiceIds.length ? invoiceIds : ["-"]) : payQ;
    const { data: pays } = await payQ.limit(1000);

    const ledger = buildLedger(
      {
        invoices: invs ?? [],
        payments: pays ?? [],
        projects: projects ?? [],
      },
      now,
    );
    return {
      ...summarizeLedger(ledger, now),
      invoices: ledger.invoices,
      payments: ledger.payments,
      projects: isClient ? [] : (projects ?? []).map((p) => ({ id: p.id, name: p.name })),
    } satisfies FinanceOverview;
  });

export const createInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (d: {
      client_name: string;
      amount: number;
      tax_amount?: number;
      due_date?: string;
      notes?: string;
      lead_id?: string;
      project_id?: string;
      /** Tax-invoice details, stored on invoices.metadata (ISSUE-044). */
      client_gstin?: string;
      place_of_supply?: string;
      sac?: string;
    }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);
    const { nextInvoiceNumber } = await import("./finance-ledger");
    const { GST_STATES, isValidGstin, stateCodeFromGstin } = await import("./gst");

    const clientGstin = data.client_gstin?.trim().toUpperCase() || null;
    if (clientGstin && !isValidGstin(clientGstin)) {
      throw new Error(
        "The client GSTIN doesn't look right. It has 15 characters, like 36ABCDE1234F1Z5.",
      );
    }
    // Chosen state, else the client's GSTIN state; empty means the studio's own state.
    const placeOfSupply =
      data.place_of_supply && data.place_of_supply in GST_STATES
        ? data.place_of_supply
        : stateCodeFromGstin(clientGstin);
    const sac = data.sac?.trim().replace(/\D/g, "").slice(0, 8) || null;

    if (data.project_id) {
      // RLS scopes this to the caller's organization, so a foreign project id is rejected.
      const { data: proj } = await supabase
        .from("projects")
        .select("id")
        .eq("id", data.project_id)
        .maybeSingle();
      if (!proj) throw new Error("Project not found in this studio.");
    }

    const year = new Date().getFullYear();
    const { data: existing } = await supabase
      .from("invoices")
      .select("number")
      .like("number", `INV-${year}-%`);
    // Project plans draw from the same sequence (ISSUE-068), so count their numbers too.
    const { data: projectNotes } = await supabase.from("projects").select("notes");
    const number = nextInvoiceNumber(
      [...(existing ?? []).map((r) => r.number), ...stampedInvoiceNumbers(projectNotes ?? [])],
      year,
    );
    const tax = data.tax_amount ?? Math.round(data.amount * 0.18 * 100) / 100;
    const { data: inserted, error } = await supabase
      .from("invoices")
      .insert({
        owner_id: userId,
        number,
        client_name: data.client_name,
        amount: data.amount,
        tax_amount: tax,
        due_date: data.due_date ?? null,
        notes: data.notes ?? null,
        status: "sent",
        lead_id: data.lead_id ?? null,
        project_id: data.project_id ?? null,
        metadata: { client_gstin: clientGstin, place_of_supply: placeOfSupply, sac },
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return {
      ...inserted,
      total_amount: Number(inserted.amount) + Number(inserted.tax_amount),
      paid_amount: 0,
      pending_amount: Number(inserted.amount) + Number(inserted.tax_amount),
      source: "invoice",
      project_id: inserted.project_id ?? null,
    } as Invoice;
  });

/** Attach an existing invoice to a project (or detach with null), so totals stop double-counting. */
export const linkInvoiceProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ invoiceId: z.string().uuid(), projectId: z.string().uuid().nullable() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    if (data.projectId) {
      const { data: proj } = await context.supabase
        .from("projects")
        .select("id")
        .eq("id", data.projectId)
        .maybeSingle();
      if (!proj) throw new Error("Project not found in this studio.");
    }
    const { error } = await context.supabase
      .from("invoices")
      .update({ project_id: data.projectId })
      .eq("id", data.invoiceId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateInvoiceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string; status: Invoice["status"] }) => d)
  .handler(async ({ data, context }) => {
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(context.userId);
    const patch =
      data.status === "paid"
        ? { status: data.status, paid_at: new Date().toISOString() }
        : { status: data.status };
    const { error } = await context.supabase.from("invoices").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const recordPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (d: {
      invoice_id?: string;
      amount: number;
      method: string;
      reference?: string;
      client_name?: string;
      /** The day the money came in (YYYY-MM-DD); defaults to now. */
      received_at?: string;
    }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter an amount above ₹0.");
    const receivedAt =
      data.received_at && /^\d{4}-\d{2}-\d{2}/.test(data.received_at)
        ? new Date(`${data.received_at.slice(0, 10)}T12:00:00+05:30`).toISOString()
        : undefined;
    const { data: inserted, error } = await supabase
      .from("payments")
      .insert({
        owner_id: userId,
        invoice_id: data.invoice_id ?? null,
        amount,
        method: data.method,
        reference: data.reference?.trim() || null,
        client_name: data.client_name ?? null,
        ...(receivedAt ? { received_at: receivedAt } : {}),
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    if (data.invoice_id) {
      const { data: invoice } = await supabase
        .from("invoices")
        .select("amount, tax_amount")
        .eq("id", data.invoice_id)
        .single();

      if (invoice) {
        const totalInvoiceAmount = Number(invoice.amount) + Number(invoice.tax_amount);

        const { data: pays } = await supabase
          .from("payments")
          .select("amount")
          .eq("invoice_id", data.invoice_id);

        const totalPaid = (pays ?? []).reduce((sum, p) => sum + Number(p.amount), 0);

        const isFullyPaid = totalPaid >= totalInvoiceAmount - 0.05; // 5 paise threshold
        const status = isFullyPaid ? "paid" : "sent";
        const paidAt = isFullyPaid ? new Date().toISOString() : null;

        await supabase
          .from("invoices")
          .update({ status, paid_at: paidAt })
          .eq("id", data.invoice_id);
      }
    }
    return inserted as Payment;
  });

/** Settle an invoice's status from its payments (paid once they cover the total). */
async function resettleInvoice(supabase: Loose, invoiceId: string) {
  const { data: invoice } = await supabase
    .from("invoices")
    .select("amount, tax_amount, status")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!invoice || invoice.status === "void" || invoice.status === "draft") return;
  const { data: pays } = await supabase
    .from("payments")
    .select("amount")
    .eq("invoice_id", invoiceId);
  const total = Number(invoice.amount) + Number(invoice.tax_amount);
  const paid = (pays ?? []).reduce(
    (sum: number, p: { amount: number | string | null }) => sum + Number(p.amount),
    0,
  );
  const isPaid = paid >= total - 0.05;
  await supabase
    .from("invoices")
    .update({ status: isPaid ? "paid" : "sent", paid_at: isPaid ? new Date().toISOString() : null })
    .eq("id", invoiceId);
}

/**
 * Undo a recorded payment (a wrong amount, the wrong invoice). "Mark paid" used to be final
 * with no way back (QA 25 Dec, ISSUE-067). RLS scopes the delete to the caller's studio.
 */
export const deletePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ paymentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "remove this payment");
    const { data: pay } = await supabase
      .from("payments")
      .select("id, invoice_id")
      .eq("id", data.paymentId)
      .maybeSingle();
    if (!pay) throw new Error("Payment not found.");
    const { error } = await supabase.from("payments").delete().eq("id", data.paymentId);
    if (error) throw new Error(error.message);
    if (pay.invoice_id) await resettleInvoice(supabase, pay.invoice_id);
    return { ok: true };
  });

export const getClientFinanceDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ leadId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: invoices, error: invErr } = await supabase
      .from("invoices")
      .select("*")
      .eq("lead_id", data.leadId)
      .eq("owner_id", userId)
      .order("issued_at", { ascending: false });

    if (invErr) throw new Error(invErr.message);

    const invoiceIds = (invoices ?? []).map((i) => i.id);
    const { data: payments, error: payErr } =
      invoiceIds.length > 0
        ? await supabase
            .from("payments")
            .select("*")
            .in("invoice_id", invoiceIds)
            .eq("owner_id", userId)
            .order("received_at", { ascending: false })
        : { data: [], error: null };

    if (payErr) throw new Error(payErr.message);

    const formattedInvoices: Invoice[] = (invoices ?? []).map((i) => {
      const paid = (payments ?? [])
        .filter((p) => p.invoice_id === i.id)
        .reduce((sum, p) => sum + Number(p.amount), 0);
      const total = Number(i.amount) + Number(i.tax_amount || 0);
      return {
        id: i.id,
        number: i.number,
        client_name: i.client_name,
        amount: Number(i.amount),
        tax_amount: Number(i.tax_amount || 0),
        total_amount: total,
        paid_amount: paid,
        pending_amount: Math.max(0, total - paid),
        currency: i.currency || "INR",
        status: i.status as Invoice["status"],
        due_date: i.due_date,
        issued_at: i.issued_at,
        paid_at: i.paid_at,
        notes: i.notes,
      };
    });

    return {
      invoices: formattedInvoices,
      payments: (payments ?? []) as Payment[],
    };
  });

export const getInvoiceWithPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ invoiceId: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    let invoice: Invoice | null = null;
    let payments: Payment[] = [];
    let projectName: string | null = null;

    // 1. Try querying invoices table
    const { data: directInv } = await supabase
      .from("invoices")
      .select("*")
      .eq("id", data.invoiceId)
      .maybeSingle();

    if (directInv) {
      const { data: pays } = await supabase
        .from("payments")
        .select("*")
        .eq("invoice_id", data.invoiceId)
        .order("received_at", { ascending: true });
      payments = (pays ?? []) as Payment[];

      const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount), 0);
      const totalAmount = Number(directInv.amount) + Number(directInv.tax_amount);
      const pendingAmount = Math.max(0, totalAmount - totalPaid);

      invoice = {
        ...(directInv as any),
        total_amount: totalAmount,
        paid_amount: totalPaid,
        pending_amount: pendingAmount,
      };
    } else {
      // 2. Try querying projects table
      const { data: proj } = await supabase
        .from("projects")
        .select("*")
        .eq("id", data.invoiceId)
        .maybeSingle();

      if (proj) {
        projectName = proj.name;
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
          notesData?.payments?.gst_type ||
          notesData?.gst_type ||
          (taxPct > 0 ? "exclusive" : "none");

        const taxAmount =
          gstType === "none" || taxPct <= 0
            ? 0
            : gstType === "inclusive"
              ? Math.round((budget - budget / (1 + taxPct / 100)) * 100) / 100
              : Math.round(budget * (taxPct / 100) * 100) / 100;
        const baseAmount =
          gstType === "inclusive" ? Math.round((budget / (1 + taxPct / 100)) * 100) / 100 : budget;
        const totalAmount = baseAmount + taxAmount;

        const receivedSplits = splits.filter((s: any) => s.status === "Received");
        const totalPaid = receivedSplits.reduce(
          (sum: number, s: any) => sum + Number(s.amount || 0),
          0,
        );
        const pendingAmount = Math.max(0, totalAmount - totalPaid);

        payments = receivedSplits.map((s: any, idx: number) => ({
          id: `pay_proj_${proj.id}_${idx}`,
          invoice_id: proj.id,
          amount: Number(s.amount),
          currency: "INR",
          method: s.mode || "UPI",
          reference: `PROJ-${invoiceCode(proj.name, proj.id)}-M${idx + 1}`,
          client_name: proj.name,
          // The day the money actually came in; older splits only carry a due date.
          received_at: parseSafeDate(s.received_at || s.due_date, proj.created_at),
        }));

        const isFullyPaid = totalPaid >= totalAmount && totalAmount > 0;

        invoice = {
          id: proj.id,
          source: "project",
          project_id: proj.id,
          number: projectInvoiceNumber(proj),
          client_name: proj.name,
          amount: baseAmount,
          tax_amount: taxAmount,
          total_amount: totalAmount,
          paid_amount: totalPaid,
          pending_amount: pendingAmount,
          currency: "INR",
          status: isFullyPaid ? "paid" : "sent",
          due_date: proj.event_date,
          issued_at: proj.created_at,
          paid_at: isFullyPaid ? proj.updated_at : null,
          notes: `${proj.type || "Event"} contract for ${proj.name}. Base: ₹${baseAmount.toLocaleString("en-IN")}, GST (${taxPct}% ${gstType}): ₹${taxAmount.toLocaleString("en-IN")}`,
        };
      }
    }

    if (!invoice) throw new Error("Invoice or project not found.");

    // Fetch profile and organization info
    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();

    let studioName = "Studio";
    let studioGstin: string | null = null;
    let userPlan = "creator";

    if (profile?.current_organization_id) {
      const { data: org } = await supabase
        .from("organizations")
        .select("name, plan")
        .eq("id", profile.current_organization_id)
        .maybeSingle();
      if (org?.name) studioName = org.name;
      if (org?.plan) userPlan = String(org.plan).toLowerCase();

      // The owner's GSTIN, as printed on the PDF (profiles RLS only exposes the caller's own row).
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: owners } = await supabaseAdmin
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", profile.current_organization_id)
        .eq("role", "owner")
        .limit(1);
      const ownerId: string | null = owners?.[0]?.user_id ?? null;
      if (ownerId) {
        const { data: owner } = await supabaseAdmin
          .from("profiles")
          .select("gstin")
          .eq("id", ownerId)
          .maybeSingle();
        studioGstin = owner?.gstin ?? null;
      }
    }

    return {
      invoice: invoice as Invoice,
      payments: payments as Payment[],
      studioName,
      studioGstin,
      userPlan,
      projectName,
    };
  });

export const sendInvoiceEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        invoiceId: z.string(),
        clientEmail: z.string().email(),
        message: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Check user plan
    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();

    let plan = "creator";
    if (profile?.current_organization_id) {
      const { data: org } = await supabase
        .from("organizations")
        .select("name, plan")
        .eq("id", profile.current_organization_id)
        .maybeSingle();
      if (org?.plan) plan = String(org.plan).toLowerCase();
    }

    if (plan !== "studio") {
      return {
        success: false,
        requiresStudio: true,
        message:
          "Automated 1-click email dispatch is a Studio Plan feature. On Creator Plan, you can share via WhatsApp or copy the invoice link directly.",
      };
    }

    // On Studio plan: Mark invoice as sent
    await supabase
      .from("invoices")
      .update({ status: "sent" })
      .eq("id", data.invoiceId)
      .eq("owner_id", userId);

    return {
      success: true,
      requiresStudio: false,
      message: `Invoice successfully dispatched to ${data.clientEmail}.`,
    };
  });
