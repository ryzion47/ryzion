import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "./shell";
import {
  Plus,
  Download,
  Send,
  Wallet,
  CreditCard,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  X,
  Loader2,
  FileText,
  Printer,
  ExternalLink,
} from "lucide-react";
import {
  getFinanceOverview,
  createInvoice,
  recordPayment,
  deletePayment,
  linkInvoiceProject,
  type FinanceOverview,
  type Invoice,
} from "@/lib/finance.functions";
import { getDocumentStorageSummary } from "@/lib/documents.functions";
import { gstInvoiceCsv } from "@/lib/finance-ledger";
import {
  GST_STATES,
  GST_STATE_OPTIONS,
  defaultSacFor,
  isValidGstin,
  stateCodeFromGstin,
} from "@/lib/gst";
import { useOrganizations } from "@/lib/org";
import { useModalA11y } from "@/hooks/use-modal-a11y";
import { todayIso } from "@/lib/format-date";

const fmtBytes = (n: number) => {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)} KB`;
  return `${n} B`;
};

const fmtINR = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)}Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)}L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}K`;
  return `₹${n.toFixed(0)}`;
};

const STATUS_TINT: Record<string, string> = {
  draft: "border-[var(--op-line-strong)] bg-white/5 text-white/60",
  sent: "border-[var(--op-brand)]/30 bg-[var(--op-brand)]/10 text-[#a8bcff]",
  paid: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  overdue: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  void: "border-white/10 bg-white/5 text-white/40",
};

export function FinancePage() {
  const loadFn = useServerFn(getFinanceOverview);
  const createFn = useServerFn(createInvoice);
  const recordFn = useServerFn(recordPayment);
  const linkFn = useServerFn(linkInvoiceProject);
  const docStorageFn = useServerFn(getDocumentStorageSummary);

  const [data, setData] = useState<FinanceOverview | null>(null);
  const [docStorage, setDocStorage] = useState<{
    count: number;
    bytes: number;
    quotations: number;
    invoices: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "sent" | "paid" | "overdue">("all");
  const [showNew, setShowNew] = useState(false);
  const { active: activeOrg } = useOrganizations();
  const emptyForm = () => ({
    client_name: "",
    amount: "",
    due_date: "",
    project_id: "",
    client_gstin: "",
    place_of_supply: "",
    sac: defaultSacFor((activeOrg as any)?.business_type),
  });
  const [form, setForm] = useState(emptyForm);
  const gstinError =
    form.client_gstin.trim() && !isValidGstin(form.client_gstin) ? "Check the GSTIN" : null;
  const [saving, setSaving] = useState(false);
  const { ref: newRef, dialogProps: newDialogProps } = useModalA11y<HTMLFormElement>(showNew, () =>
    setShowNew(false),
  );

  const reload = () => {
    setLoading(true);
    loadFn({})
      .then((r) => setData(r as FinanceOverview))
      .finally(() => setLoading(false));
  };
  useEffect(reload, [loadFn]);
  useEffect(() => {
    docStorageFn({})
      .then((r) => setDocStorage(r as any))
      .catch(() => setDocStorage(null));
  }, [docStorageFn]);

  const invoicesFiltered = useMemo(() => {
    if (!data) return [];
    if (filter === "all") return data.invoices;
    return data.invoices.filter((i) => i.status === filter);
  }, [data, filter]);

  const submitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.client_name || !form.amount || gstinError) return;
    setSaving(true);
    try {
      await createFn({
        data: {
          client_name: form.client_name,
          amount: Number(form.amount),
          due_date: form.due_date || undefined,
          project_id: form.project_id || undefined,
          client_gstin: form.client_gstin.trim() || undefined,
          place_of_supply: form.place_of_supply || undefined,
          sac: form.sac.trim() || undefined,
        },
      });
      setShowNew(false);
      setForm(emptyForm());
      reload();
    } catch (err: any) {
      toast.error("Could not create the invoice", { description: err?.message ?? String(err) });
    } finally {
      setSaving(false);
    }
  };

  // "Mark paid" asks how much came in, when and how, and can be undone. It used to settle the
  // whole invoice in one click as "manual", with no way back (QA 25 Dec, ISSUE-067).
  const [paying, setPaying] = useState<Invoice | null>(null);
  const undoFn = useServerFn(deletePayment);
  const savePayment = async (
    inv: Invoice,
    v: { amount: number; received_at: string; method: string; reference: string },
  ) => {
    const pay = await recordFn({
      data: {
        invoice_id: inv.id,
        amount: v.amount,
        method: v.method,
        reference: v.reference || undefined,
        received_at: v.received_at,
        client_name: inv.client_name,
      },
    });
    setPaying(null);
    reload();
    toast.success(`₹${v.amount.toLocaleString("en-IN")} recorded on ${inv.number}`, {
      // Long enough to notice a slip; the invoice page can also remove it later.
      duration: 12000,
      action: {
        label: "Undo",
        onClick: async () => {
          try {
            await undoFn({ data: { paymentId: (pay as { id: string }).id } });
            toast.success("Payment removed");
            reload();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Couldn't undo the payment");
          }
        },
      },
    });
  };

  const linkProject = async (inv: Invoice, projectId: string) => {
    await linkFn({ data: { invoiceId: inv.id, projectId: projectId || null } });
    reload();
  };

  const exportCsv = () => {
    if (!data) return;
    // One row per issued invoice; projects already covered by a linked invoice are excluded.
    const csv = gstInvoiceCsv({
      invoices: data.invoices,
      payments: data.payments,
      supersededProjectIds: [],
    });
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ryzion-gst-invoices-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const k = data;
  const kpis = [
    {
      icon: Wallet,
      label: "Collected (30d)",
      value: k ? fmtINR(k.collected30d) : "—",
      trend: k ? `${k.payments.length} payments` : "",
      up: true,
      tint: "from-emerald-400 to-teal-300",
    },
    {
      icon: Clock,
      label: "Outstanding",
      value: k ? fmtINR(k.outstanding) : "—",
      trend: k ? `${k.outstandingCount} invoices` : "",
      up: null,
      tint: "from-amber-300 to-rose-300",
    },
    {
      icon: AlertTriangle,
      label: "Overdue",
      value: k ? fmtINR(k.overdue) : "—",
      trend: k ? `${k.overdueCount} clients` : "",
      up: false,
      tint: "from-rose-400 to-orange-300",
    },
    {
      icon: TrendingUp,
      label: "Avg. days to pay",
      value: k ? String(k.avgDaysToPay || "—") : "—",
      trend: "rolling avg",
      up: true,
      tint: "from-[var(--op-brand)] to-purple-500",
    },
  ] as const;

  return (
    <Layout activePath="/app/finance" breadcrumb={["Studio", "Finance"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Finance</h1>
          <p className="mt-2 text-sm text-white/50">
            {loading
              ? "Loading…"
              : k
                ? `${fmtINR(k.collected30d)} collected · ${fmtINR(k.outstanding)} outstanding · ${k.overdueCount} overdue`
                : "No data yet"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportCsv}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export GST list
          </button>
          <button
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black"
          >
            <Plus className="h-3.5 w-3.5" />
            New invoice
          </button>
        </div>
      </div>

      <div className="mb-8 grid gap-4 md:grid-cols-4">
        {kpis.map((k, i) => (
          <motion.div
            key={k.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            className="relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl"
          >
            <div
              className={`absolute -right-12 -top-12 h-32 w-32 rounded-full bg-gradient-to-br ${k.tint} opacity-15 blur-2xl`}
            />
            <k.icon className="h-4 w-4 text-white/70" />
            <div className="mt-3 text-[11px] uppercase tracking-widest text-white/40">
              {k.label}
            </div>
            <div className="mt-1 text-2xl font-semibold">{k.value}</div>
            <div
              className={`mt-1 inline-flex items-center gap-1 text-[11px] ${k.up === null ? "text-white/50" : k.up ? "text-emerald-300" : "text-rose-300"}`}
            >
              {k.up === true && <ArrowUpRight className="h-3 w-3" />}
              {k.up === false && <ArrowDownRight className="h-3 w-3" />}
              {k.trend}
            </div>
          </motion.div>
        ))}
      </div>

      {docStorage && docStorage.count > 0 && (
        <div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] px-5 py-3 text-xs text-white/60">
          <span className="inline-flex items-center gap-1.5 font-medium text-white/80">
            <FileText className="h-3.5 w-3.5 text-[#a8bcff]" />
            Invoices &amp; Quotations in storage
          </span>
          <span>
            <strong className="text-white/90">{docStorage.count}</strong> documents
          </span>
          <span>
            <strong className="text-white/90">{docStorage.invoices}</strong> invoices ·{" "}
            <strong className="text-white/90">{docStorage.quotations}</strong> quotations
          </span>
          <span>
            <strong className="text-white/90">{fmtBytes(docStorage.bytes)}</strong> used
          </span>
        </div>
      )}

      {/* The invoice table gets the full width below 1536px, and scrolls sideways (with the
          actions pinned right) when it still doesn't fit. Beside the side panel, with the box
          clipping overflow, PDF / Share / Mark paid were cut off at every laptop width and on
          phones (QA 24 Dec run 2, ISSUE-043). */}
      <div className="grid gap-6 2xl:grid-cols-[1.6fr_1fr]">
        <div className="min-w-0 overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <h2 className="text-sm font-medium">Invoices</h2>
            <div className="flex gap-1.5 text-[10px]">
              {(["all", "sent", "paid", "overdue"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setFilter(t)}
                  className={`rounded-full px-2 py-0.5 capitalize ${filter === t ? "bg-white text-black" : "border border-[var(--op-line-strong)]"}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-5 w-5 animate-spin text-white/40" />
            </div>
          ) : invoicesFiltered.length === 0 ? (
            <div className="py-16 text-center text-sm text-white/40">
              No invoices yet. Click <b className="text-white/70">New invoice</b> to create one.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
                  <tr>
                    {/* Invoice and client stay in view while the amounts scroll (ISSUE-068). */}
                    <th className="sticky left-0 z-10 w-[148px] min-w-[148px] bg-[var(--op-panel)] px-4 py-3 text-left font-medium">
                      Invoice
                    </th>
                    <th className="sticky left-[148px] z-10 min-w-[180px] bg-[var(--op-panel)] px-4 py-3 text-left font-medium shadow-[12px_0_12px_-12px_rgba(0,0,0,0.5)]">
                      Client
                    </th>
                    <th className="px-4 py-3 text-right font-medium">Total</th>
                    <th className="px-4 py-3 text-right font-medium text-emerald-400">Paid</th>
                    <th className="px-4 py-3 text-right font-medium text-amber-400">Pending</th>
                    <th className="px-4 py-3 text-left font-medium">Due</th>
                    <th className="px-4 py-3 text-left font-medium">Status</th>
                    <th className="sticky right-0 bg-[var(--op-panel)] px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invoicesFiltered.map((inv) => {
                    const total = Number(
                      inv.total_amount || Number(inv.amount) + Number(inv.tax_amount),
                    );
                    const paid = Number(inv.paid_amount || 0);
                    const pending = Number(
                      inv.pending_amount !== undefined
                        ? inv.pending_amount
                        : Math.max(0, total - paid),
                    );

                    return (
                      <tr
                        key={inv.id}
                        className="border-t border-white/5 hover:bg-white/[0.03] transition"
                      >
                        <td className="sticky left-0 z-10 w-[148px] min-w-[148px] bg-[var(--op-panel)] px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                          <a
                            href={`/app/finance/invoices/${inv.id}`}
                            className="text-white/80 hover:text-white underline decoration-white/20 underline-offset-2"
                          >
                            {inv.number}
                          </a>
                        </td>
                        <td className="sticky left-[148px] z-10 min-w-[180px] bg-[var(--op-panel)] px-4 py-3 font-medium text-white/90 shadow-[12px_0_12px_-12px_rgba(0,0,0,0.5)]">
                          <a href={`/app/finance/invoices/${inv.id}`} className="hover:text-white">
                            {inv.client_name}
                          </a>
                          {inv.source === "project" ? (
                            <div className="mt-0.5 text-[10px] font-normal text-white/40">
                              Project payment plan
                            </div>
                          ) : (
                            <select
                              aria-label={`Project for ${inv.number}`}
                              value={inv.project_id ?? ""}
                              onChange={(e) => linkProject(inv, e.target.value)}
                              className="mt-0.5 block max-w-[11rem] truncate bg-transparent text-[10px] font-normal text-white/40 hover:text-white/70 focus:outline-none"
                            >
                              <option value="">No project</option>
                              {(data?.projects ?? []).map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-white/90">
                          ₹{total.toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-emerald-400">
                          ₹{paid.toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-amber-300">
                          ₹{pending.toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-3 text-white/60 text-xs">
                          {inv.due_date && !isNaN(new Date(inv.due_date).getTime())
                            ? new Date(inv.due_date).toLocaleDateString("en-IN", {
                                month: "short",
                                day: "numeric",
                              })
                            : inv.due_date || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] capitalize ${STATUS_TINT[inv.status]}`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="sticky right-0 bg-[var(--op-panel)] px-4 py-3 text-right shadow-[-12px_0_12px_-12px_rgba(0,0,0,0.5)]">
                          <div className="inline-flex items-center gap-1.5 justify-end whitespace-nowrap">
                            <a
                              href={`/app/finance/invoices/${inv.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2.5 py-1 text-[10px] font-medium text-white/80 hover:bg-white/10 hover:text-white transition"
                              title="View & Print Invoice / Receipt PDF"
                            >
                              <FileText className="h-3 w-3 text-indigo-300" />
                              PDF
                            </a>
                            {inv.status === "paid" ? (
                              <span className="text-[10px] text-emerald-300 inline-flex items-center gap-1 px-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Settled
                              </span>
                            ) : inv.source === "project" ? (
                              // Project plans are settled split by split on the project itself.
                              <a
                                href={`/app/projects/${inv.id}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-[10px] text-white/70 hover:bg-white/10 hover:text-white"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Payments
                              </a>
                            ) : (
                              <>
                                <a
                                  href={`/app/finance/invoices/${inv.id}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-[10px] text-white/70 hover:bg-white/10 hover:text-white"
                                  title="Share on WhatsApp or email from the invoice page"
                                >
                                  <Send className="h-3 w-3" />
                                  Share
                                </a>
                                <button
                                  onClick={() => setPaying(inv)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[10px] font-medium text-black hover:bg-white/90"
                                >
                                  Record payment
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-medium">
              <CreditCard className="h-4 w-4" />
              Recent payments
            </h2>
            <div className="space-y-2">
              {(data?.payments ?? []).slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3"
                >
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400/25 to-teal-300/25 text-[10px] font-semibold uppercase text-emerald-200">
                    {p.method.slice(0, 3)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between text-sm">
                      <span className="truncate capitalize">{p.method.replace("_", " ")}</span>
                      <span className="font-medium">
                        ₹{Number(p.amount).toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-white/40">
                      {p.client_name ?? "—"} ·{" "}
                      {p.received_at && !isNaN(new Date(p.received_at).getTime())
                        ? new Date(p.received_at).toLocaleDateString("en-IN", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })
                        : "Recent"}
                    </div>
                  </div>
                </div>
              ))}
              {!loading && !data?.payments.length && (
                <div className="text-xs text-white/40">No payments recorded yet.</div>
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-4 text-sm font-medium">GST snapshot</h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                ["Output GST", fmtINR(data?.gst.output ?? 0)],
                ["Input GST", fmtINR(data?.gst.input ?? 0)],
                ["Net payable", fmtINR(data?.gst.net ?? 0)],
                ["Return due", data?.gst.dueLabel ?? "—"],
              ].map(([kk, v]) => (
                <div key={kk} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                  <div className="text-white/40 text-[10px]">{kk}</div>
                  <div className="mt-1 font-medium">{v}</div>
                </div>
              ))}
            </div>
            <button
              onClick={exportCsv}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-medium text-black"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Export GST invoice list (CSV)
            </button>
          </div>
        </div>
      </div>

      {paying && (
        <RecordPaymentDialog
          invoice={paying}
          onClose={() => setPaying(null)}
          onSave={(v) => savePayment(paying, v)}
        />
      )}

      {showNew && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowNew(false)}
        >
          <form
            ref={newRef}
            {...newDialogProps}
            aria-label="New invoice"
            onClick={(e) => e.stopPropagation()}
            onSubmit={submitInvoice}
            className="w-full max-w-md rounded-3xl border border-[var(--op-line-strong)] bg-[#0b0b10] p-6 outline-none"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">New invoice</h3>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="text-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block text-xs">
                <span className="text-white/50">Project (optional)</span>
                <select
                  value={form.project_id}
                  onChange={(e) => {
                    const project = data?.projects.find((p) => p.id === e.target.value);
                    setForm({
                      ...form,
                      project_id: e.target.value,
                      client_name: form.client_name || project?.name || "",
                    });
                  }}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                >
                  <option value="">No project</option>
                  {(data?.projects ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-[10px] text-white/35">
                  Linked invoices replace the project&apos;s payment plan in your totals, so nothing
                  is counted twice.
                </span>
              </label>
              <label className="block text-xs">
                <span className="text-white/50">Client</span>
                <input
                  required
                  value={form.client_name}
                  onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                  placeholder="Aarav × Sneha"
                />
              </label>
              <label className="block text-xs">
                <span className="text-white/50">Amount (₹, ex-GST)</span>
                <input
                  required
                  type="number"
                  min="0"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                  placeholder="250000"
                />
              </label>
              <label className="block text-xs">
                <span className="text-white/50">Due date</span>
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                />
              </label>
              {/* Printed on the tax invoice: GST is split CGST + SGST inside your state and
                  IGST across states (ISSUE-044). */}
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs">
                  <span className="flex justify-between text-white/50">
                    Client GSTIN
                    {gstinError && <span className="text-rose-400">{gstinError}</span>}
                  </span>
                  <input
                    value={form.client_gstin}
                    onChange={(e) =>
                      setForm({ ...form, client_gstin: e.target.value.toUpperCase() })
                    }
                    maxLength={15}
                    className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm font-mono outline-none"
                    placeholder="For business clients"
                  />
                </label>
                <label className="block text-xs">
                  <span className="text-white/50">SAC</span>
                  <input
                    value={form.sac}
                    onChange={(e) => setForm({ ...form, sac: e.target.value.replace(/\D/g, "") })}
                    maxLength={8}
                    inputMode="numeric"
                    className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm font-mono outline-none"
                    placeholder="998383"
                  />
                </label>
              </div>
              <label className="block text-xs">
                <span className="text-white/50">Place of supply</span>
                <select
                  value={form.place_of_supply}
                  onChange={(e) => setForm({ ...form, place_of_supply: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
                >
                  <option value="">
                    {stateCodeFromGstin(form.client_gstin)
                      ? `From client GSTIN: ${GST_STATES[stateCodeFromGstin(form.client_gstin)!]}`
                      : "Your own state"}
                  </option>
                  {GST_STATE_OPTIONS.map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name} ({code})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              disabled={saving}
              className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-sm font-medium text-black disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Create & send
                </>
              )}
            </button>
          </form>
        </div>
      )}
    </Layout>
  );
}

const PAY_METHODS = ["UPI", "Bank transfer", "Cash", "Card", "Cheque", "Other"];

/** How much came in, on which day and how: recorded against one invoice. */
function RecordPaymentDialog({
  invoice,
  onClose,
  onSave,
}: {
  invoice: Invoice;
  onClose: () => void;
  onSave: (v: {
    amount: number;
    received_at: string;
    method: string;
    reference: string;
  }) => Promise<void>;
}) {
  const pending = Number(invoice.pending_amount || 0);
  const [amount, setAmount] = useState(String(pending || ""));
  const [date, setDate] = useState(todayIso());
  const [method, setMethod] = useState("UPI");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const { ref, dialogProps } = useModalA11y<HTMLFormElement>(true, onClose, {
    labelledBy: "record-payment-title",
  });
  const value = Number(amount);
  const error =
    !amount || !(value > 0)
      ? "Enter the amount received."
      : value > pending + 0.5
        ? `That's more than the ₹${pending.toLocaleString("en-IN")} still due.`
        : !date
          ? "Pick the day it came in."
          : date > todayIso()
            ? "The date can't be in the future."
            : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        ref={ref}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (error) return;
          setBusy(true);
          try {
            await onSave({ amount: value, received_at: date, method, reference: reference.trim() });
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Couldn't record the payment");
          } finally {
            setBusy(false);
          }
        }}
        className="w-full max-w-sm space-y-4 rounded-3xl border border-[var(--op-line-strong)] bg-[#0b0b10] p-6 outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="record-payment-title" className="text-lg font-semibold">
              Record payment
            </h3>
            <p className="mt-0.5 text-xs text-white/50">
              {invoice.number} · {invoice.client_name} · ₹{pending.toLocaleString("en-IN")} due
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-white/40 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <label className="block text-xs">
          <span className="text-white/50">Amount received (₹)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs">
            <span className="text-white/50">Received on</span>
            <input
              type="date"
              value={date}
              max={todayIso()}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs">
            <span className="text-white/50">Method</span>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm"
            >
              {PAY_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-xs">
          <span className="text-white/50">Reference (optional)</span>
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="UPI ref, cheque no…"
            className="mt-1 w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm"
          />
        </label>
        {error && amount !== "" && (
          <p role="alert" className="text-xs text-rose-300">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white/70"
          >
            Cancel
          </button>
          <button
            disabled={busy || !!error}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />} Record ₹
            {(value > 0 ? value : 0).toLocaleString("en-IN")}
          </button>
        </div>
      </form>
    </div>
  );
}
