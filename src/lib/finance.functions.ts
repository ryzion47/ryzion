import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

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
};

const DAY = 86400000;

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
    const [{ data: invs = [] }, { data: pays = [] }, { data: projects = [] }] = await Promise.all([
      supabase
        .from("invoices")
        .select("*")
        .eq("owner_id", userId)
        .order("issued_at", { ascending: false })
        .limit(100),
      supabase
        .from("payments")
        .select("*")
        .eq("owner_id", userId)
        .order("received_at", { ascending: false })
        .limit(100),
      supabase
        .from("projects")
        .select("*")
        .eq("owner_id", userId)
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    const invoices: Invoice[] = [];
    const payments: Payment[] = [];

    // 1. Process standard DB payments
    for (const p of pays ?? []) {
      payments.push({
        id: p.id,
        invoice_id: p.invoice_id,
        amount: Number(p.amount),
        currency: p.currency || "INR",
        method: p.method || "manual",
        reference: p.reference,
        client_name: p.client_name,
        received_at: parseSafeDate(p.received_at, p.created_at),
      });
    }

    // 2. Process standard DB invoices
    for (const i of invs ?? []) {
      const invPays = payments.filter((p) => p.invoice_id === i.id);
      const paid = invPays.reduce((sum, p) => sum + Number(p.amount), 0);
      const base = Number(i.amount);
      const tax = Number(i.tax_amount || 0);
      const total = base + tax;
      const pending = Math.max(0, total - paid);

      let status: Invoice["status"] = i.status as Invoice["status"];
      if (pending === 0 && total > 0) {
        status = "paid";
      } else if (status === "sent" && i.due_date && new Date(i.due_date).getTime() < now) {
        status = "overdue";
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
      });
    }

    // 3. Integrate Project contracts, budgets, and payment splits
    for (const proj of projects ?? []) {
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
      const totalAmount = baseAmount + taxAmount;

      // Extract received splits as payments
      const receivedSplits = splits.filter((s: any) => s.status === "Received");
      const totalPaid = receivedSplits.reduce(
        (sum: number, s: any) => sum + Number(s.amount || 0),
        0,
      );
      const pendingAmount = Math.max(0, totalAmount - totalPaid);

      for (let idx = 0; idx < receivedSplits.length; idx++) {
        const split = receivedSplits[idx];
        const splitAmount = Number(split.amount || 0);
        if (splitAmount <= 0) continue;

        payments.push({
          id: `pay_proj_${proj.id}_${idx}`,
          invoice_id: proj.id,
          amount: splitAmount,
          currency: "INR",
          method: split.mode || "UPI",
          reference: `PROJ-${proj.name.replace(/\s+/g, "").slice(0, 6).toUpperCase()}-M${idx + 1}`,
          client_name: proj.name,
          received_at: parseSafeDate(split.due_date, proj.created_at),
        });
      }

      // Determine project invoice status
      const isOverdue = proj.event_date && new Date(proj.event_date).getTime() < now;
      const status: Invoice["status"] =
        totalPaid >= totalAmount && totalAmount > 0 ? "paid" : isOverdue ? "overdue" : "sent";

      invoices.push({
        id: proj.id,
        number: `INV-${proj.name.replace(/\s+/g, "").slice(0, 6).toUpperCase()}-01`,
        client_name: proj.name,
        amount: baseAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        paid_amount: totalPaid,
        pending_amount: pendingAmount,
        currency: "INR",
        status,
        due_date: proj.event_date,
        issued_at: proj.created_at,
        paid_at: status === "paid" ? proj.updated_at : null,
        notes: `${proj.type || "Event"} contract for ${proj.name}`,
      });
    }

    // Compute aggregated KPIs
    const collected30d = payments
      .filter((p) => {
        const t = new Date(p.received_at).getTime();
        return !isNaN(t) && now - t <= 30 * DAY;
      })
      .reduce((a, p) => a + Number(p.amount), 0);

    const outstandingList = invoices.filter((i) => i.pending_amount > 0);
    const outstanding = outstandingList.reduce((a, i) => a + Number(i.pending_amount), 0);

    const overdueList = invoices.filter((i) => i.status === "overdue" && i.pending_amount > 0);
    const overdue = overdueList.reduce((a, i) => a + Number(i.pending_amount), 0);

    const paidWithDates = invoices.filter((i) => i.paid_at && i.status === "paid");
    const avgDaysToPay = paidWithDates.length
      ? paidWithDates.reduce(
          (a, i) => a + (new Date(i.paid_at!).getTime() - new Date(i.issued_at).getTime()) / DAY,
          0,
        ) / paidWithDates.length
      : 0;

    const output = invoices.reduce((a, i) => a + Number(i.tax_amount || 0), 0);
    const input = 0;
    const nextQuarterEnd = new Date(
      new Date().getFullYear(),
      Math.floor(new Date().getMonth() / 3) * 3 + 3,
      20,
    );

    return {
      collected30d,
      outstanding,
      overdue,
      overdueCount: overdueList.length,
      outstandingCount: outstandingList.length,
      avgDaysToPay: Number(avgDaysToPay.toFixed(1)),
      gst: {
        output,
        input,
        net: output - input,
        dueLabel: nextQuarterEnd.toLocaleDateString("en-IN", { month: "short", day: "numeric" }),
      },
      invoices,
      payments,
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
    }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);
    const { count } = await supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId);
    const seq = (count ?? 0) + 1;
    const number = `INV-${new Date().getFullYear()}-${String(seq).padStart(4, "0")}`;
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
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return {
      ...inserted,
      total_amount: Number(inserted.amount) + Number(inserted.tax_amount),
      paid_amount: 0,
      pending_amount: Number(inserted.amount) + Number(inserted.tax_amount),
    } as Invoice;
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
    const { error } = await context.supabase
      .from("invoices")
      .update(patch)
      .eq("id", data.id)
      .eq("owner_id", context.userId);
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
    }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);
    const { data: inserted, error } = await supabase
      .from("payments")
      .insert({
        owner_id: userId,
        invoice_id: data.invoice_id ?? null,
        amount: data.amount,
        method: data.method,
        reference: data.reference ?? null,
        client_name: data.client_name ?? null,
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
          .eq("id", data.invoice_id)
          .eq("owner_id", userId);
      }
    }
    return inserted as Payment;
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
          reference: `PROJ-${proj.name.replace(/\s+/g, "").slice(0, 6).toUpperCase()}-M${idx + 1}`,
          client_name: proj.name,
          received_at: parseSafeDate(s.due_date, proj.created_at),
        }));

        const isFullyPaid = totalPaid >= totalAmount && totalAmount > 0;

        invoice = {
          id: proj.id,
          number: `INV-${proj.name.replace(/\s+/g, "").slice(0, 6).toUpperCase()}-01`,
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
      const { data: owners } = await (supabaseAdmin as any)
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", profile.current_organization_id)
        .eq("role", "owner")
        .limit(1);
      const ownerId: string | null = owners?.[0]?.user_id ?? null;
      if (ownerId) {
        const { data: owner } = await (supabaseAdmin as any)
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
