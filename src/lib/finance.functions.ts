import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type Invoice = {
  id: string;
  number: string;
  client_name: string;
  amount: number;
  tax_amount: number;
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

export const getFinanceOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const now = Date.now();
    const [{ data: invs = [] }, { data: pays = [] }] = await Promise.all([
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
    ]);

    const invoices = (invs ?? []) as Invoice[];
    const payments = (pays ?? []) as Payment[];

    // auto-mark overdue for display
    for (const i of invoices) {
      if (i.status === "sent" && i.due_date && new Date(i.due_date).getTime() < now) {
        i.status = "overdue";
      }
    }

    const collected30d = payments
      .filter((p) => now - new Date(p.received_at).getTime() <= 30 * DAY)
      .reduce((a, p) => a + Number(p.amount), 0);
    const outstandingList = invoices.filter((i) => i.status === "sent" || i.status === "overdue");
    const outstanding = outstandingList.reduce(
      (a, i) => a + Number(i.amount) + Number(i.tax_amount),
      0,
    );
    const overdueList = invoices.filter((i) => i.status === "overdue");
    const overdue = overdueList.reduce((a, i) => a + Number(i.amount) + Number(i.tax_amount), 0);

    const paidWithDates = invoices.filter((i) => i.paid_at && i.status === "paid");
    const avgDaysToPay = paidWithDates.length
      ? paidWithDates.reduce(
          (a, i) => a + (new Date(i.paid_at!).getTime() - new Date(i.issued_at).getTime()) / DAY,
          0,
        ) / paidWithDates.length
      : 0;

    const output = invoices.reduce((a, i) => a + Number(i.tax_amount || 0), 0);
    // Input tax credits are tracked separately once vendor bills ship; keep at 0 until then.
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
  .inputValidator(
    (d: {
      client_name: string;
      amount: number;
      tax_amount?: number;
      due_date?: string;
      notes?: string;
    }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { count } = await supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId);
    const seq = (count ?? 0) + 1;
    const number = `INV-${new Date().getFullYear()}-${String(seq).padStart(4, "0")}`;
    const { data: inserted, error } = await supabase
      .from("invoices")
      .insert({
        owner_id: userId,
        number,
        client_name: data.client_name,
        amount: data.amount,
        tax_amount: data.tax_amount ?? Math.round(data.amount * 0.18 * 100) / 100,
        due_date: data.due_date ?? null,
        notes: data.notes ?? null,
        status: "sent",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return inserted as Invoice;
  });

export const updateInvoiceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; status: Invoice["status"] }) => d)
  .handler(async ({ data, context }) => {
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
  .inputValidator(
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
      await supabase
        .from("invoices")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .eq("id", data.invoice_id)
        .eq("owner_id", userId);
    }
    return inserted as Payment;
  });
